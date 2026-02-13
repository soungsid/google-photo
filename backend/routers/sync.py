from fastapi import APIRouter, HTTPException, Request, Depends, BackgroundTasks
from datetime import datetime, timezone
from typing import Optional
import os
import logging
import asyncio
from motor.motor_asyncio import AsyncIOMotorDatabase

from models.photo import PhotoBase, SyncStatus
from models.user import User
from routers.auth import get_current_user
from services.google_photos import GooglePhotosService
from services.image_processor import ImageProcessor

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/sync", tags=["sync"])

# Store sync status in memory (in production, use Redis)
sync_tasks = {}


def get_db(request: Request) -> AsyncIOMotorDatabase:
    return request.app.state.db


async def sync_photos_task(user_id: str, db, access_token: str, refresh_token: str):
    """Background task to sync photos from Google Photos."""
    try:
        # Update status to syncing
        await db.sync_status.update_one(
            {"user_id": user_id},
            {"$set": {
                "status": "syncing",
                "started_at": datetime.now(timezone.utc).isoformat(),
                "error_message": None
            }}
        )
        
        google_service = GooglePhotosService(access_token, refresh_token)
        processor = ImageProcessor()
        
        # Get existing photo IDs to avoid duplicates
        existing_ids = set()
        async for doc in db.photos.find(
            {"user_id": user_id, "google_photo_id": {"$ne": None}},
            {"google_photo_id": 1}
        ):
            existing_ids.add(doc["google_photo_id"])
        
        # Fetch photos from Google
        page_token = None
        total_processed = 0
        total_items = 0
        
        while True:
            items, next_page_token, total = await google_service.list_media_items(page_token)
            
            if total_items == 0:
                total_items = total
                await db.sync_status.update_one(
                    {"user_id": user_id},
                    {"$set": {"total_items": total_items}}
                )
            
            for item in items:
                if item["id"] in existing_ids:
                    total_processed += 1
                    continue
                
                try:
                    # Download photo
                    file_path = await google_service.download_media(item, user_id)
                    
                    if file_path:
                        # Process image
                        photo_data = await processor.process_image(
                            file_path, 
                            item.get("mimeType", "image/jpeg")
                        )
                        
                        # Parse date
                        taken_date = None
                        if "mediaMetadata" in item:
                            creation_time = item["mediaMetadata"].get("creationTime")
                            if creation_time:
                                try:
                                    taken_date = datetime.fromisoformat(creation_time.replace("Z", "+00:00"))
                                except:
                                    pass
                        
                        # Create photo record
                        photo = PhotoBase(
                            google_photo_id=item["id"],
                            filename=item.get("filename", "unknown"),
                            file_path=file_path,
                            mime_type=item.get("mimeType", "image/jpeg"),
                            size_bytes=photo_data.get("size_bytes", 0),
                            width=photo_data.get("width"),
                            height=photo_data.get("height"),
                            taken_date=taken_date,
                            phash=photo_data.get("phash"),
                            dhash=photo_data.get("dhash"),
                            ahash=photo_data.get("ahash"),
                            sharpness_score=photo_data.get("sharpness_score")
                        )
                        
                        photo_doc = photo.model_dump()
                        photo_doc["user_id"] = user_id
                        photo_doc["upload_date"] = photo_doc["upload_date"].isoformat()
                        if photo_doc.get("taken_date"):
                            photo_doc["taken_date"] = photo_doc["taken_date"].isoformat()
                        
                        await db.photos.insert_one(photo_doc)
                
                except Exception as e:
                    logger.error(f"Error processing item {item.get('id')}: {e}")
                
                total_processed += 1
                
                # Update progress
                if total_processed % 10 == 0:
                    await db.sync_status.update_one(
                        {"user_id": user_id},
                        {"$set": {"processed_items": total_processed}}
                    )
            
            if not next_page_token:
                break
            
            page_token = next_page_token
            await asyncio.sleep(0.5)  # Rate limiting
        
        # Mark as completed
        await db.sync_status.update_one(
            {"user_id": user_id},
            {"$set": {
                "status": "completed",
                "processed_items": total_processed,
                "completed_at": datetime.now(timezone.utc).isoformat()
            }}
        )
        
    except Exception as e:
        logger.error(f"Sync error for user {user_id}: {e}")
        await db.sync_status.update_one(
            {"user_id": user_id},
            {"$set": {
                "status": "error",
                "error_message": str(e)
            }}
        )


@router.post("/start")
async def start_sync(
    request: Request,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user)
):
    """Start photo synchronization from Google Photos."""
    db = get_db(request)
    
    # Check if user has Google tokens
    user_doc = await db.users.find_one({"id": current_user.id}, {"_id": 0})
    
    if not user_doc or not user_doc.get("access_token"):
        raise HTTPException(
            status_code=400, 
            detail="Tokens Google non disponibles. Veuillez vous reconnecter."
        )
    
    # Check if sync is already running
    existing_status = await db.sync_status.find_one(
        {"user_id": current_user.id},
        {"_id": 0}
    )
    
    if existing_status and existing_status.get("status") == "syncing":
        raise HTTPException(status_code=400, detail="Synchronisation déjà en cours")
    
    # Create or update sync status
    sync_status = SyncStatus(
        user_id=current_user.id,
        status="pending",
        started_at=datetime.now(timezone.utc)
    )
    
    status_doc = sync_status.model_dump()
    status_doc["started_at"] = status_doc["started_at"].isoformat() if status_doc["started_at"] else None
    
    await db.sync_status.update_one(
        {"user_id": current_user.id},
        {"$set": status_doc},
        upsert=True
    )
    
    # Start background sync
    background_tasks.add_task(
        sync_photos_task,
        current_user.id,
        db,
        user_doc["access_token"],
        user_doc.get("refresh_token")
    )
    
    return {"message": "Synchronisation démarrée", "status": "pending"}


@router.get("/status")
async def get_sync_status(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Get current sync status."""
    db = get_db(request)
    
    status = await db.sync_status.find_one(
        {"user_id": current_user.id},
        {"_id": 0}
    )
    
    if not status:
        return {
            "status": "idle",
            "total_items": 0,
            "processed_items": 0,
            "error_message": None
        }
    
    return {
        "status": status.get("status", "idle"),
        "total_items": status.get("total_items", 0),
        "processed_items": status.get("processed_items", 0),
        "error_message": status.get("error_message"),
        "started_at": status.get("started_at"),
        "completed_at": status.get("completed_at")
    }


@router.post("/stop")
async def stop_sync(
    request: Request,
    current_user: User = Depends(get_current_user)
):
    """Stop current sync (marks as stopped, actual task may continue)."""
    db = get_db(request)
    
    await db.sync_status.update_one(
        {"user_id": current_user.id},
        {"$set": {"status": "stopped"}}
    )
    
    return {"message": "Synchronisation arrêtée"}
