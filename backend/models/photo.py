from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List
from datetime import datetime, timezone
import uuid


class Location(BaseModel):
    lat: Optional[float] = None
    lng: Optional[float] = None


class PhotoBase(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    google_photo_id: Optional[str] = None
    filename: str
    file_path: str
    thumbnail_path: Optional[str] = None
    mime_type: str
    size_bytes: int
    width: Optional[int] = None
    height: Optional[int] = None
    taken_date: Optional[datetime] = None
    upload_date: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    location: Optional[Location] = None
    phash: Optional[str] = None
    dhash: Optional[str] = None
    ahash: Optional[str] = None
    sharpness_score: Optional[float] = None
    similar_group_id: Optional[str] = None
    tags: List[str] = Field(default_factory=list)
    is_deleted: bool = False
    deleted_at: Optional[datetime] = None


class PhotoCreate(BaseModel):
    filename: str
    mime_type: str
    size_bytes: int
    google_photo_id: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    taken_date: Optional[datetime] = None
    location: Optional[Location] = None


class PhotoUpdate(BaseModel):
    tags: Optional[List[str]] = None
    similar_group_id: Optional[str] = None


class PhotoResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str
    google_photo_id: Optional[str] = None
    filename: str
    file_path: str
    thumbnail_path: Optional[str] = None
    mime_type: str
    size_bytes: int
    width: Optional[int] = None
    height: Optional[int] = None
    taken_date: Optional[datetime] = None
    upload_date: datetime
    location: Optional[Location] = None
    phash: Optional[str] = None
    sharpness_score: Optional[float] = None
    similar_group_id: Optional[str] = None
    tags: List[str] = []
    is_deleted: bool = False


class PhotoListResponse(BaseModel):
    photos: List[PhotoResponse]
    total: int
    page: int
    page_size: int
    total_pages: int


class DuplicateGroup(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    photos: List[PhotoResponse]
    similarity_score: float
    suggested_keep_id: str
    reason: str


class DuplicateGroupsResponse(BaseModel):
    groups: List[DuplicateGroup]
    total_groups: int
    total_duplicates: int
    space_saveable_bytes: int


class SyncStatus(BaseModel):
    model_config = ConfigDict(extra="ignore")
    
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    status: str  # "idle", "syncing", "completed", "error"
    total_items: int = 0
    processed_items: int = 0
    error_message: Optional[str] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    last_sync_token: Optional[str] = None
