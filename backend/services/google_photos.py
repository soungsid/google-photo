import os
import logging
import aiofiles
import httpx
from pathlib import Path
from typing import Optional, Tuple, List

logger = logging.getLogger(__name__)

MEDIA_DIR = Path("/app/media/photos")


class GooglePhotosService:
    """Service for interacting with Google Photos API."""
    
    BASE_URL = "https://photoslibrary.googleapis.com/v1"
    
    def __init__(self, access_token: str, refresh_token: Optional[str] = None):
        self.access_token = access_token
        self.refresh_token = refresh_token
        self.client_id = os.environ.get("GOOGLE_CLIENT_ID")
        self.client_secret = os.environ.get("GOOGLE_CLIENT_SECRET")
    
    async def _refresh_access_token(self) -> bool:
        """Refresh the access token using the refresh token."""
        if not self.refresh_token or not self.client_id or not self.client_secret:
            return False
        
        try:
            async with httpx.AsyncClient() as client:
                response = await client.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "refresh_token": self.refresh_token,
                        "client_id": self.client_id,
                        "client_secret": self.client_secret,
                        "grant_type": "refresh_token"
                    }
                )
                
                if response.status_code == 200:
                    tokens = response.json()
                    self.access_token = tokens["access_token"]
                    return True
        except Exception as e:
            logger.error(f"Error refreshing token: {e}")
        
        return False
    
    async def _make_request(self, method: str, url: str, **kwargs) -> Optional[httpx.Response]:
        """Make an authenticated request with automatic token refresh."""
        headers = kwargs.pop("headers", {})
        headers["Authorization"] = f"Bearer {self.access_token}"
        
        async with httpx.AsyncClient(timeout=60.0) as client:
            response = await client.request(method, url, headers=headers, **kwargs)
            
            if response.status_code == 401:
                # Try to refresh token
                if await self._refresh_access_token():
                    headers["Authorization"] = f"Bearer {self.access_token}"
                    response = await client.request(method, url, headers=headers, **kwargs)
            
            return response
    
    async def list_media_items(
        self, 
        page_token: Optional[str] = None, 
        page_size: int = 100
    ) -> Tuple[List[dict], Optional[str], int]:
        """
        List media items from Google Photos.
        
        Returns:
            Tuple of (items, next_page_token, total_count)
        """
        params = {"pageSize": page_size}
        if page_token:
            params["pageToken"] = page_token
        
        response = await self._make_request(
            "GET",
            f"{self.BASE_URL}/mediaItems",
            params=params
        )
        
        if not response or response.status_code != 200:
            logger.error(f"Error listing media items: {response.text if response else 'No response'}")
            return [], None, 0
        
        data = response.json()
        items = data.get("mediaItems", [])
        next_page = data.get("nextPageToken")
        
        # Google doesn't provide total count, estimate from items
        total = len(items) * 10 if next_page else len(items)
        
        return items, next_page, total
    
    async def get_media_item(self, item_id: str) -> Optional[dict]:
        """Get a single media item by ID."""
        response = await self._make_request(
            "GET",
            f"{self.BASE_URL}/mediaItems/{item_id}"
        )
        
        if not response or response.status_code != 200:
            return None
        
        return response.json()
    
    async def download_media(self, item: dict, user_id: str) -> Optional[str]:
        """
        Download a media item to local storage.
        
        Returns:
            Local file path if successful, None otherwise
        """
        base_url = item.get("baseUrl")
        if not base_url:
            return None
        
        # Determine download URL based on media type
        mime_type = item.get("mimeType", "image/jpeg")
        if mime_type.startswith("video/"):
            download_url = f"{base_url}=dv"  # Download video
        else:
            download_url = f"{base_url}=d"  # Download full resolution image
        
        # Create user directory with date organization
        filename = item.get("filename", f"{item['id']}.jpg")
        
        # Try to get date from metadata
        date_taken = None
        if "mediaMetadata" in item:
            creation_time = item["mediaMetadata"].get("creationTime")
            if creation_time:
                try:
                    from datetime import datetime
                    date_taken = datetime.fromisoformat(creation_time.replace("Z", "+00:00"))
                except:
                    pass
        
        # Organize by year/month
        if date_taken:
            subdir = f"{date_taken.year}/{date_taken.month:02d}"
        else:
            subdir = "unknown"
        
        user_dir = MEDIA_DIR / user_id / subdir
        user_dir.mkdir(parents=True, exist_ok=True)
        
        file_path = user_dir / filename
        
        # Download file
        try:
            async with httpx.AsyncClient(timeout=120.0) as client:
                response = await client.get(
                    download_url,
                    headers={"Authorization": f"Bearer {self.access_token}"},
                    follow_redirects=True
                )
                
                if response.status_code != 200:
                    logger.error(f"Error downloading {filename}: {response.status_code}")
                    return None
                
                async with aiofiles.open(file_path, "wb") as f:
                    await f.write(response.content)
                
                return str(file_path)
        
        except Exception as e:
            logger.error(f"Error downloading media {filename}: {e}")
            return None
    
    async def search_media(
        self,
        query: Optional[str] = None,
        date_filter: Optional[dict] = None,
        content_filter: Optional[dict] = None,
        page_token: Optional[str] = None
    ) -> Tuple[List[dict], Optional[str]]:
        """
        Search media items with filters.
        
        Args:
            query: Text query
            date_filter: Filter by date range
            content_filter: Filter by content categories
            page_token: Pagination token
        """
        body = {"pageSize": 100}
        
        filters = {}
        if date_filter:
            filters["dateFilter"] = date_filter
        if content_filter:
            filters["contentFilter"] = content_filter
        
        if filters:
            body["filters"] = filters
        if page_token:
            body["pageToken"] = page_token
        
        response = await self._make_request(
            "POST",
            f"{self.BASE_URL}/mediaItems:search",
            json=body
        )
        
        if not response or response.status_code != 200:
            return [], None
        
        data = response.json()
        return data.get("mediaItems", []), data.get("nextPageToken")
