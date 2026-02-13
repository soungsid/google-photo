from fastapi import APIRouter, HTTPException, Request, Depends, Query, UploadFile, File
from datetime import datetime, timezone
from typing import Optional, List
import os
import logging
import aiofiles
from pathlib import Path
from motor.motor_asyncio import AsyncIOMotorDatabase

from models.photo import (
    PhotoBase, PhotoResponse, PhotoListResponse, PhotoUpdate
)
from models.user import User
from routers.auth import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/photos", tags=["photos"])

MEDIA_DIR = Path("/app/media/photos")
MEDIA_DIR.mkdir(parents=True, exist_ok=True)


def get_db(request: Request) -> AsyncIOMotorDatabase:
    return request.app.state.db


@router.get("", response_model=PhotoListResponse)
async def get_photos(
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    search: Optional[str] = None,
    media_type: Optional[str] = None,  # "photo" or "video"
    start_date: Optional[datetime] = None,
    end_date: Optional[datetime] = None,
    min_size: Optional[int] = None,
    max_size: Optional[int] = None,
    sort_by: str = Query("taken_date", regex="^(taken_date|filename|size_bytes)$"),
    sort_order: str = Query("desc", regex="^(asc|desc)$"),
    include_deleted: bool = False,
    current_user: User = Depends(get_current_user)
):
    """Get paginated list of photos with filters."""
    db = get_db(request)
    
    # Build query
    query = {"user_id": current_user.id}
    
    if not include_deleted:
        query["is_deleted"] = {"$ne": True}
    
    if search:
        query["$or"] = [
            {"filename": {"$regex": search, "$options": "i"}},
            {"tags": {"$regex": search, "$options": "i"}}
        ]
    
    if media_type:
        if media_type == "photo":
            query["mime_type"] = {"$regex": "^image/"}
        elif media_type == "video":
            query["mime_type"] = {"$regex": "^video/"}
    
    if start_date:
        query["taken_date"] = {"$gte": start_date.isoformat()}
    if end_date:
        if "taken_date" in query:
            query["taken_date"]["$lte"] = end_date.isoformat()
        else:
            query["taken_date"] = {"$lte": end_date.isoformat()}
    
    if min_size:
        query["size_bytes"] = {"$gte": min_size}
    if max_size:
        if "size_bytes" in query:
            query["size_bytes"]["$lte"] = max_size
        else:
            query["size_bytes"] = {"$lte": max_size}
    
    # Get total count
    total = await db.photos.count_documents(query)
    total_pages = (total + page_size - 1) // page_size
    
    # Sort direction
    sort_dir = -1 if sort_order == "desc" else 1
    
    # Get photos with pagination
    skip = (page - 1) * page_size
    photos_cursor = db.photos.find(query, {"_id": 0}).sort(sort_by, sort_dir).skip(skip).limit(page_size)
    photos = await photos_cursor.to_list(page_size)
    
    # Convert datetime strings back to datetime objects
    for photo in photos:
        if isinstance(photo.get("taken_date"), str):
            try:
                photo["taken_date"] = datetime.fromisoformat(photo["taken_date"])
            except:
                photo["taken_date"] = None
        if isinstance(photo.get("upload_date"), str):
            photo["upload_date"] = datetime.fromisoformat(photo["upload_date"])
    
    return PhotoListResponse(
        photos=[PhotoResponse(**p) for p in photos],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )


@router.get("/search")
async def search_photos(
    request: Request,
    q: str = Query(..., min_length=1),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user)
):
    """Full-text search in photos using MongoDB text index."""
    db = get_db(request)
    
    # Try text search first, fallback to regex
    try:
        query = {
            "user_id": current_user.id,
            "is_deleted": {"$ne": True},
            "$text": {"$search": q}
        }
        total = await db.photos.count_documents(query)
        
        skip = (page - 1) * page_size
        photos_cursor = db.photos.find(
            query, 
            {"_id": 0, "score": {"$meta": "textScore"}}
        ).sort([("score", {"$meta": "textScore"})]).skip(skip).limit(page_size)
        photos = await photos_cursor.to_list(page_size)
    except:
        # Fallback to regex search
        query = {
            "user_id": current_user.id,
            "is_deleted": {"$ne": True},
            "$or": [
                {"filename": {"$regex": q, "$options": "i"}},
                {"tags": {"$regex": q, "$options": "i"}}
            ]
        }
        total = await db.photos.count_documents(query)
        
        skip = (page - 1) * page_size
        photos_cursor = db.photos.find(query, {"_id": 0}).skip(skip).limit(page_size)
        photos = await photos_cursor.to_list(page_size)
    
    # Convert datetime strings
    for photo in photos:
        if isinstance(photo.get("taken_date"), str):
            try:
                photo["taken_date"] = datetime.fromisoformat(photo["taken_date"])
            except:
                photo["taken_date"] = None
        if isinstance(photo.get("upload_date"), str):
            photo["upload_date"] = datetime.fromisoformat(photo["upload_date"])
        photo.pop("score", None)
    
    total_pages = (total + page_size - 1) // page_size
    
    return PhotoListResponse(
        photos=[PhotoResponse(**p) for p in photos],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )


@router.get("/stats")
async def get_stats(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Get photo library statistics."""
    db = get_db(request)
    
    base_query = {"user_id": current_user.id, "is_deleted": {"$ne": True}}
    
    # Total photos and videos
    total_photos = await db.photos.count_documents({**base_query, "mime_type": {"$regex": "^image/"}})
    total_videos = await db.photos.count_documents({**base_query, "mime_type": {"$regex": "^video/"}})
    
    # Total size
    pipeline = [
        {"$match": base_query},
        {"$group": {"_id": None, "total_size": {"$sum": "$size_bytes"}}}
    ]
    size_result = await db.photos.aggregate(pipeline).to_list(1)
    total_size = size_result[0]["total_size"] if size_result else 0
    
    # Duplicates count
    duplicates = await db.photos.count_documents({
        **base_query, 
        "similar_group_id": {"$ne": None}
    })
    
    # Trash count
    trash_count = await db.photos.count_documents({
        "user_id": current_user.id, 
        "is_deleted": True
    })
    
    # Size in trash
    trash_pipeline = [
        {"$match": {"user_id": current_user.id, "is_deleted": True}},
        {"$group": {"_id": None, "total_size": {"$sum": "$size_bytes"}}}
    ]
    trash_size_result = await db.photos.aggregate(trash_pipeline).to_list(1)
    trash_size = trash_size_result[0]["total_size"] if trash_size_result else 0
    
    return {
        "total_photos": total_photos,
        "total_videos": total_videos,
        "total_items": total_photos + total_videos,
        "total_size_bytes": total_size,
        "duplicates_count": duplicates,
        "trash_count": trash_count,
        "trash_size_bytes": trash_size
    }


@router.get("/timeline")
async def get_timeline(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Get photos grouped by date for timeline view."""
    db = get_db(request)
    
    pipeline = [
        {"$match": {"user_id": current_user.id, "is_deleted": {"$ne": True}}},
        {"$addFields": {
            "date_parsed": {
                "$dateFromString": {
                    "dateString": "$taken_date",
                    "onError": "$upload_date",
                    "onNull": "$upload_date"
                }
            }
        }},
        {"$group": {
            "_id": {
                "year": {"$year": "$date_parsed"},
                "month": {"$month": "$date_parsed"},
                "day": {"$dayOfMonth": "$date_parsed"}
            },
            "count": {"$sum": 1},
            "photos": {"$push": {
                "id": "$id",
                "filename": "$filename",
                "thumbnail_path": "$thumbnail_path",
                "file_path": "$file_path",
                "mime_type": "$mime_type"
            }}
        }},
        {"$sort": {"_id.year": -1, "_id.month": -1, "_id.day": -1}},
        {"$limit": 100}
    ]
    
    try:
        results = await db.photos.aggregate(pipeline).to_list(100)
    except:
        # Fallback if dates aren't properly stored
        results = []
    
    timeline = []
    for item in results:
        date_key = item["_id"]
        if date_key.get("year"):
            timeline.append({
                "date": f"{date_key['year']}-{date_key['month']:02d}-{date_key['day']:02d}",
                "count": item["count"],
                "photos": item["photos"][:6]  # Limit preview photos
            })
    
    return {"timeline": timeline}


@router.get("/{photo_id}", response_model=PhotoResponse)
async def get_photo(
    photo_id: str,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Get a single photo by ID."""
    db = get_db(request)
    
    photo = await db.photos.find_one(
        {"id": photo_id, "user_id": current_user.id},
        {"_id": 0}
    )
    
    if not photo:
        raise HTTPException(status_code=404, detail="Photo non trouvée")
    
    # Convert datetime strings
    if isinstance(photo.get("taken_date"), str):
        try:
            photo["taken_date"] = datetime.fromisoformat(photo["taken_date"])
        except:
            photo["taken_date"] = None
    if isinstance(photo.get("upload_date"), str):
        photo["upload_date"] = datetime.fromisoformat(photo["upload_date"])
    
    return PhotoResponse(**photo)


@router.patch("/{photo_id}", response_model=PhotoResponse)
async def update_photo(
    photo_id: str,
    update: PhotoUpdate,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Update photo metadata."""
    db = get_db(request)
    
    update_data = {k: v for k, v in update.model_dump().items() if v is not None}
    
    if not update_data:
        raise HTTPException(status_code=400, detail="Aucune donnée à mettre à jour")
    
    result = await db.photos.update_one(
        {"id": photo_id, "user_id": current_user.id},
        {"$set": update_data}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Photo non trouvée")
    
    photo = await db.photos.find_one({"id": photo_id}, {"_id": 0})
    
    # Convert datetime strings
    if isinstance(photo.get("taken_date"), str):
        try:
            photo["taken_date"] = datetime.fromisoformat(photo["taken_date"])
        except:
            photo["taken_date"] = None
    if isinstance(photo.get("upload_date"), str):
        photo["upload_date"] = datetime.fromisoformat(photo["upload_date"])
    
    return PhotoResponse(**photo)


@router.delete("/{photo_id}")
async def delete_photo(
    photo_id: str,
    request: Request,
    permanent: bool = False,
    current_user: User = Depends(get_current_user)
):
    """Move photo to trash or permanently delete."""
    db = get_db(request)
    
    photo = await db.photos.find_one(
        {"id": photo_id, "user_id": current_user.id},
        {"_id": 0}
    )
    
    if not photo:
        raise HTTPException(status_code=404, detail="Photo non trouvée")
    
    if permanent:
        # Permanently delete
        await db.photos.delete_one({"id": photo_id, "user_id": current_user.id})
        
        # Delete files
        try:
            file_path = Path(photo["file_path"])
            if file_path.exists():
                file_path.unlink()
            if photo.get("thumbnail_path"):
                thumb_path = Path(photo["thumbnail_path"])
                if thumb_path.exists():
                    thumb_path.unlink()
        except Exception as e:
            logger.error(f"Error deleting files: {e}")
        
        return {"message": "Photo supprimée définitivement"}
    else:
        # Move to trash
        await db.photos.update_one(
            {"id": photo_id, "user_id": current_user.id},
            {"$set": {
                "is_deleted": True,
                "deleted_at": datetime.now(timezone.utc).isoformat()
            }}
        )
        return {"message": "Photo déplacée vers la corbeille"}


@router.post("/{photo_id}/restore")
async def restore_photo(
    photo_id: str,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Restore a photo from trash."""
    db = get_db(request)
    
    result = await db.photos.update_one(
        {"id": photo_id, "user_id": current_user.id, "is_deleted": True},
        {"$set": {"is_deleted": False, "deleted_at": None}}
    )
    
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Photo non trouvée dans la corbeille")
    
    return {"message": "Photo restaurée"}


@router.get("/trash/list", response_model=PhotoListResponse)
async def get_trash(
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=100),
    current_user: User = Depends(get_current_user)
):
    """Get photos in trash."""
    db = get_db(request)
    
    query = {"user_id": current_user.id, "is_deleted": True}
    
    total = await db.photos.count_documents(query)
    total_pages = (total + page_size - 1) // page_size
    
    skip = (page - 1) * page_size
    photos_cursor = db.photos.find(query, {"_id": 0}).sort("deleted_at", -1).skip(skip).limit(page_size)
    photos = await photos_cursor.to_list(page_size)
    
    # Convert datetime strings
    for photo in photos:
        if isinstance(photo.get("taken_date"), str):
            try:
                photo["taken_date"] = datetime.fromisoformat(photo["taken_date"])
            except:
                photo["taken_date"] = None
        if isinstance(photo.get("upload_date"), str):
            photo["upload_date"] = datetime.fromisoformat(photo["upload_date"])
    
    return PhotoListResponse(
        photos=[PhotoResponse(**p) for p in photos],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages
    )


@router.delete("/trash/empty")
async def empty_trash(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Permanently delete all photos in trash."""
    db = get_db(request)
    
    # Get all photos in trash
    photos = await db.photos.find(
        {"user_id": current_user.id, "is_deleted": True},
        {"_id": 0, "file_path": 1, "thumbnail_path": 1}
    ).to_list(None)
    
    # Delete files
    for photo in photos:
        try:
            file_path = Path(photo["file_path"])
            if file_path.exists():
                file_path.unlink()
            if photo.get("thumbnail_path"):
                thumb_path = Path(photo["thumbnail_path"])
                if thumb_path.exists():
                    thumb_path.unlink()
        except Exception as e:
            logger.error(f"Error deleting files: {e}")
    
    # Delete from database
    result = await db.photos.delete_many({"user_id": current_user.id, "is_deleted": True})
    
    return {"message": f"{result.deleted_count} photo(s) supprimée(s) définitivement"}


@router.post("/upload")
async def upload_photo(
    request: Request,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user)
):
    """Upload a photo directly (for testing or manual upload)."""
    from services.image_processor import ImageProcessor
    
    db = get_db(request)
    
    # Validate file type
    allowed_types = ["image/jpeg", "image/png", "image/gif", "image/webp", "video/mp4", "video/quicktime"]
    if file.content_type not in allowed_types:
        raise HTTPException(status_code=400, detail="Type de fichier non supporté")
    
    # Create user directory
    user_dir = MEDIA_DIR / current_user.id
    user_dir.mkdir(parents=True, exist_ok=True)
    
    # Generate unique filename
    import uuid
    ext = Path(file.filename).suffix
    unique_filename = f"{uuid.uuid4()}{ext}"
    file_path = user_dir / unique_filename
    
    # Save file
    async with aiofiles.open(file_path, "wb") as f:
        content = await file.read()
        await f.write(content)
    
    # Get file size
    file_size = file_path.stat().st_size
    
    # Process image to extract metadata and generate hashes
    processor = ImageProcessor()
    photo_data = await processor.process_image(str(file_path), file.content_type)
    
    # Create photo record
    photo = PhotoBase(
        user_id=current_user.id,
        filename=file.filename,
        file_path=str(file_path),
        mime_type=file.content_type,
        size_bytes=file_size,
        width=photo_data.get("width"),
        height=photo_data.get("height"),
        phash=photo_data.get("phash"),
        dhash=photo_data.get("dhash"),
        ahash=photo_data.get("ahash"),
        sharpness_score=photo_data.get("sharpness_score")
    )
    
    photo_doc = photo.model_dump()
    photo_doc["user_id"] = current_user.id
    photo_doc["upload_date"] = photo_doc["upload_date"].isoformat()
    if photo_doc.get("taken_date"):
        photo_doc["taken_date"] = photo_doc["taken_date"].isoformat()
    
    await db.photos.insert_one(photo_doc)
    
    return {"message": "Photo téléchargée", "photo_id": photo.id}
