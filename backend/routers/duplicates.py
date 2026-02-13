from fastapi import APIRouter, HTTPException, Request, Depends, BackgroundTasks, Query
from datetime import datetime, timezone
from typing import List, Optional
import logging
from motor.motor_asyncio import AsyncIOMotorDatabase

from models.photo import PhotoResponse, DuplicateGroup, DuplicateGroupsResponse
from models.user import User
from routers.auth import get_current_user
from services.duplicate_detector import DuplicateDetector

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/duplicates", tags=["duplicates"])

# Store analysis status in memory
analysis_tasks = {}


def get_db(request: Request) -> AsyncIOMotorDatabase:
    return request.app.state.db


async def analyze_duplicates_task(user_id: str, db, threshold: float):
    """Background task to analyze photos for duplicates."""
    try:
        # Update status
        await db.duplicate_analysis.update_one(
            {"user_id": user_id},
            {"$set": {
                "status": "analyzing",
                "started_at": datetime.now(timezone.utc).isoformat()
            }},
            upsert=True
        )
        
        detector = DuplicateDetector(threshold=threshold)
        
        # Get all photos with hashes
        photos = await db.photos.find(
            {
                "user_id": user_id,
                "is_deleted": {"$ne": True},
                "phash": {"$ne": None}
            },
            {"_id": 0}
        ).to_list(None)
        
        if len(photos) < 2:
            await db.duplicate_analysis.update_one(
                {"user_id": user_id},
                {"$set": {
                    "status": "completed",
                    "completed_at": datetime.now(timezone.utc).isoformat(),
                    "groups_found": 0
                }}
            )
            return
        
        # Find duplicates
        groups = detector.find_duplicates(photos)
        
        # Clear existing groups
        await db.photos.update_many(
            {"user_id": user_id},
            {"$set": {"similar_group_id": None}}
        )
        
        # Update photos with group IDs
        for group in groups:
            group_id = group["id"]
            for photo_id in [p["id"] for p in group["photos"]]:
                await db.photos.update_one(
                    {"id": photo_id},
                    {"$set": {"similar_group_id": group_id}}
                )
        
        # Store groups
        await db.duplicate_groups.delete_many({"user_id": user_id})
        for group in groups:
            group["user_id"] = user_id
            await db.duplicate_groups.insert_one(group)
        
        # Update status
        await db.duplicate_analysis.update_one(
            {"user_id": user_id},
            {"$set": {
                "status": "completed",
                "completed_at": datetime.now(timezone.utc).isoformat(),
                "groups_found": len(groups)
            }}
        )
        
    except Exception as e:
        logger.error(f"Duplicate analysis error for user {user_id}: {e}")
        await db.duplicate_analysis.update_one(
            {"user_id": user_id},
            {"$set": {
                "status": "error",
                "error_message": str(e)
            }}
        )


@router.post("/analyze")
async def analyze_duplicates(
    request: Request,
    background_tasks: BackgroundTasks,
    threshold: float = Query(0.85, ge=0.5, le=1.0),
    current_user: User = Depends(get_current_user)
):
    """Start duplicate analysis."""
    db = get_db(request)
    
    # Check if analysis is already running
    existing = await db.duplicate_analysis.find_one(
        {"user_id": current_user.id},
        {"_id": 0}
    )
    
    if existing and existing.get("status") == "analyzing":
        raise HTTPException(status_code=400, detail="Analyse déjà en cours")
    
    # Start background analysis
    background_tasks.add_task(
        analyze_duplicates_task,
        current_user.id,
        db,
        threshold
    )
    
    return {"message": "Analyse des doublons démarrée", "status": "pending"}


@router.get("/status")
async def get_analysis_status(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Get duplicate analysis status."""
    db = get_db(request)
    
    status = await db.duplicate_analysis.find_one(
        {"user_id": current_user.id},
        {"_id": 0}
    )
    
    if not status:
        return {
            "status": "idle",
            "groups_found": 0
        }
    
    return {
        "status": status.get("status", "idle"),
        "groups_found": status.get("groups_found", 0),
        "started_at": status.get("started_at"),
        "completed_at": status.get("completed_at"),
        "error_message": status.get("error_message")
    }


@router.get("/groups", response_model=DuplicateGroupsResponse)
async def get_duplicate_groups(
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=50),
    current_user: User = Depends(get_current_user)
):
    """Get duplicate photo groups."""
    db = get_db(request)
    
    # Get groups
    skip = (page - 1) * page_size
    groups_cursor = db.duplicate_groups.find(
        {"user_id": current_user.id},
        {"_id": 0}
    ).skip(skip).limit(page_size)
    
    groups = await groups_cursor.to_list(page_size)
    
    # Get fresh photo data for each group
    result_groups = []
    total_duplicates = 0
    space_saveable = 0
    
    for group in groups:
        photo_ids = [p["id"] for p in group["photos"]]
        photos = await db.photos.find(
            {"id": {"$in": photo_ids}, "is_deleted": {"$ne": True}},
            {"_id": 0}
        ).to_list(len(photo_ids))
        
        if len(photos) < 2:
            continue
        
        # Convert datetime strings
        for photo in photos:
            if isinstance(photo.get("taken_date"), str):
                try:
                    photo["taken_date"] = datetime.fromisoformat(photo["taken_date"])
                except:
                    photo["taken_date"] = None
            if isinstance(photo.get("upload_date"), str):
                photo["upload_date"] = datetime.fromisoformat(photo["upload_date"])
        
        # Calculate space saveable (all except the best one)
        sorted_photos = sorted(photos, key=lambda p: (
            p.get("sharpness_score") or 0,
            (p.get("width") or 0) * (p.get("height") or 0),
            p.get("size_bytes") or 0
        ), reverse=True)
        
        best_photo = sorted_photos[0]
        duplicates_size = sum(p.get("size_bytes", 0) for p in sorted_photos[1:])
        space_saveable += duplicates_size
        total_duplicates += len(sorted_photos) - 1
        
        result_groups.append(DuplicateGroup(
            id=group["id"],
            photos=[PhotoResponse(**p) for p in sorted_photos],
            similarity_score=group.get("similarity_score", 0.9),
            suggested_keep_id=best_photo["id"],
            reason=_get_keep_reason(best_photo, sorted_photos[1:])
        ))
    
    total_groups = await db.duplicate_groups.count_documents({"user_id": current_user.id})
    
    return DuplicateGroupsResponse(
        groups=result_groups,
        total_groups=total_groups,
        total_duplicates=total_duplicates,
        space_saveable_bytes=space_saveable
    )


def _get_keep_reason(best: dict, others: list) -> str:
    """Generate a reason for why a photo should be kept."""
    reasons = []
    
    best_resolution = (best.get("width") or 0) * (best.get("height") or 0)
    best_sharpness = best.get("sharpness_score") or 0
    best_size = best.get("size_bytes") or 0
    
    for other in others:
        other_resolution = (other.get("width") or 0) * (other.get("height") or 0)
        other_sharpness = other.get("sharpness_score") or 0
        
        if best_resolution > other_resolution:
            reasons.append("meilleure résolution")
        if best_sharpness > other_sharpness:
            reasons.append("plus nette")
        if best_size > other.get("size_bytes", 0):
            reasons.append("meilleure qualité")
    
    unique_reasons = list(set(reasons))
    if not unique_reasons:
        return "Premier fichier du groupe"
    
    return ", ".join(unique_reasons[:2]).capitalize()


@router.post("/cleanup")
async def cleanup_duplicates(
    request: Request,
    group_ids: Optional[List[str]] = None,
    keep_photo_ids: Optional[List[str]] = None,
    current_user: User = Depends(get_current_user)
):
    """Delete duplicate photos, keeping the specified ones."""
    db = get_db(request)
    
    deleted_count = 0
    space_freed = 0
    
    if group_ids:
        # Delete all duplicates from specified groups except the suggested keep
        for group_id in group_ids:
            group = await db.duplicate_groups.find_one(
                {"id": group_id, "user_id": current_user.id},
                {"_id": 0}
            )
            
            if not group:
                continue
            
            # Get photos in group
            photo_ids = [p["id"] for p in group["photos"]]
            photos = await db.photos.find(
                {"id": {"$in": photo_ids}},
                {"_id": 0}
            ).to_list(len(photo_ids))
            
            # Find best to keep
            sorted_photos = sorted(photos, key=lambda p: (
                p.get("sharpness_score") or 0,
                (p.get("width") or 0) * (p.get("height") or 0),
                p.get("size_bytes") or 0
            ), reverse=True)
            
            keep_id = sorted_photos[0]["id"]
            
            # Move others to trash
            for photo in sorted_photos[1:]:
                await db.photos.update_one(
                    {"id": photo["id"]},
                    {"$set": {
                        "is_deleted": True,
                        "deleted_at": datetime.now(timezone.utc).isoformat()
                    }}
                )
                deleted_count += 1
                space_freed += photo.get("size_bytes", 0)
    
    elif keep_photo_ids:
        # Delete all photos not in keep list from their groups
        for keep_id in keep_photo_ids:
            photo = await db.photos.find_one(
                {"id": keep_id, "user_id": current_user.id},
                {"_id": 0}
            )
            
            if not photo or not photo.get("similar_group_id"):
                continue
            
            group_id = photo["similar_group_id"]
            
            # Find other photos in same group
            other_photos = await db.photos.find(
                {
                    "similar_group_id": group_id,
                    "user_id": current_user.id,
                    "id": {"$ne": keep_id},
                    "is_deleted": {"$ne": True}
                },
                {"_id": 0}
            ).to_list(None)
            
            # Move to trash
            for other in other_photos:
                await db.photos.update_one(
                    {"id": other["id"]},
                    {"$set": {
                        "is_deleted": True,
                        "deleted_at": datetime.now(timezone.utc).isoformat()
                    }}
                )
                deleted_count += 1
                space_freed += other.get("size_bytes", 0)
    
    return {
        "message": f"{deleted_count} photo(s) déplacée(s) vers la corbeille",
        "deleted_count": deleted_count,
        "space_freed_bytes": space_freed
    }


@router.delete("/groups/{group_id}")
async def dismiss_group(
    group_id: str,
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Dismiss a duplicate group (mark as not duplicates)."""
    db = get_db(request)
    
    # Remove group
    result = await db.duplicate_groups.delete_one(
        {"id": group_id, "user_id": current_user.id}
    )
    
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Groupe non trouvé")
    
    # Clear group ID from photos
    await db.photos.update_many(
        {"similar_group_id": group_id, "user_id": current_user.id},
        {"$set": {"similar_group_id": None}}
    )
    
    return {"message": "Groupe ignoré"}
