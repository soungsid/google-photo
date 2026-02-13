import logging
from pathlib import Path
from typing import Optional
import imagehash
from PIL import Image
import cv2
import numpy as np

logger = logging.getLogger(__name__)


class ImageProcessor:
    """Process images to extract metadata and compute hashes."""
    
    def __init__(self):
        self.supported_image_types = ["image/jpeg", "image/png", "image/gif", "image/webp"]
        self.supported_video_types = ["video/mp4", "video/quicktime", "video/mpeg"]
    
    async def process_image(self, file_path: str, mime_type: str) -> dict:
        """
        Process an image file to extract metadata and compute hashes.
        
        Returns:
            dict with: width, height, phash, dhash, ahash, sharpness_score, size_bytes
        """
        result = {
            "width": None,
            "height": None,
            "phash": None,
            "dhash": None,
            "ahash": None,
            "sharpness_score": None,
            "size_bytes": 0
        }
        
        path = Path(file_path)
        if not path.exists():
            return result
        
        result["size_bytes"] = path.stat().st_size
        
        # Only process images (skip videos for hash computation)
        if mime_type not in self.supported_image_types:
            return result
        
        try:
            # Open image with PIL
            with Image.open(file_path) as img:
                result["width"] = img.width
                result["height"] = img.height
                
                # Convert to RGB if necessary
                if img.mode != "RGB":
                    img = img.convert("RGB")
                
                # Compute perceptual hashes
                result["phash"] = str(imagehash.phash(img))
                result["dhash"] = str(imagehash.dhash(img))
                result["ahash"] = str(imagehash.average_hash(img))
                
                # Compute sharpness using Laplacian variance
                result["sharpness_score"] = self._compute_sharpness(file_path)
        
        except Exception as e:
            logger.error(f"Error processing image {file_path}: {e}")
        
        return result
    
    def _compute_sharpness(self, file_path: str) -> Optional[float]:
        """Compute image sharpness using Laplacian variance."""
        try:
            img = cv2.imread(file_path)
            if img is None:
                return None
            
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            laplacian = cv2.Laplacian(gray, cv2.CV_64F)
            variance = laplacian.var()
            
            return round(variance, 2)
        except Exception as e:
            logger.error(f"Error computing sharpness for {file_path}: {e}")
            return None
    
    def compare_hashes(self, hash1: str, hash2: str) -> float:
        """
        Compare two perceptual hashes and return similarity score.
        
        Returns:
            float between 0 (different) and 1 (identical)
        """
        if not hash1 or not hash2:
            return 0.0
        
        try:
            h1 = imagehash.hex_to_hash(hash1)
            h2 = imagehash.hex_to_hash(hash2)
            
            # Hamming distance
            distance = h1 - h2
            max_distance = len(h1.hash.flatten())
            
            similarity = 1 - (distance / max_distance)
            return round(similarity, 4)
        except Exception as e:
            logger.error(f"Error comparing hashes: {e}")
            return 0.0
    
    async def generate_thumbnail(self, file_path: str, output_path: str, size: tuple = (300, 300)) -> Optional[str]:
        """Generate a thumbnail for an image."""
        try:
            with Image.open(file_path) as img:
                img.thumbnail(size, Image.Resampling.LANCZOS)
                
                # Ensure output directory exists
                Path(output_path).parent.mkdir(parents=True, exist_ok=True)
                
                # Save as JPEG
                if img.mode in ("RGBA", "P"):
                    img = img.convert("RGB")
                
                img.save(output_path, "JPEG", quality=85)
                return output_path
        except Exception as e:
            logger.error(f"Error generating thumbnail for {file_path}: {e}")
            return None
