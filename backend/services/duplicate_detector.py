import logging
from typing import List, Dict
import uuid
import imagehash

logger = logging.getLogger(__name__)


class DuplicateDetector:
    """Detect duplicate and similar photos using perceptual hashing."""
    
    def __init__(self, threshold: float = 0.85):
        """
        Initialize detector.
        
        Args:
            threshold: Similarity threshold (0.0 - 1.0). Higher = stricter matching.
        """
        self.threshold = threshold
    
    def find_duplicates(self, photos: List[dict]) -> List[dict]:
        """
        Find groups of similar photos.
        
        Args:
            photos: List of photo dictionaries with phash field
            
        Returns:
            List of duplicate groups with similarity scores
        """
        groups = []
        used_ids = set()
        
        # Sort photos by hash for faster comparison
        photos_with_hash = [p for p in photos if p.get("phash")]
        
        for i, photo1 in enumerate(photos_with_hash):
            if photo1["id"] in used_ids:
                continue
            
            group = [photo1]
            
            for j, photo2 in enumerate(photos_with_hash[i + 1:], i + 1):
                if photo2["id"] in used_ids:
                    continue
                
                similarity = self._compare_photos(photo1, photo2)
                
                if similarity >= self.threshold:
                    group.append(photo2)
                    used_ids.add(photo2["id"])
            
            if len(group) > 1:
                used_ids.add(photo1["id"])
                
                # Find best photo to keep
                best = self._select_best(group)
                
                groups.append({
                    "id": str(uuid.uuid4()),
                    "photos": group,
                    "similarity_score": self._calculate_group_similarity(group),
                    "suggested_keep_id": best["id"]
                })
        
        return groups
    
    def _compare_photos(self, photo1: dict, photo2: dict) -> float:
        """Compare two photos using multiple hash types."""
        scores = []
        
        # Compare phash
        if photo1.get("phash") and photo2.get("phash"):
            score = self._hash_similarity(photo1["phash"], photo2["phash"])
            scores.append(score * 1.5)  # Weight phash higher
        
        # Compare dhash
        if photo1.get("dhash") and photo2.get("dhash"):
            score = self._hash_similarity(photo1["dhash"], photo2["dhash"])
            scores.append(score)
        
        # Compare ahash
        if photo1.get("ahash") and photo2.get("ahash"):
            score = self._hash_similarity(photo1["ahash"], photo2["ahash"])
            scores.append(score)
        
        if not scores:
            return 0.0
        
        # Weighted average
        return sum(scores) / (len(scores) + 0.5)
    
    def _hash_similarity(self, hash1: str, hash2: str) -> float:
        """Calculate similarity between two hash strings."""
        try:
            h1 = imagehash.hex_to_hash(hash1)
            h2 = imagehash.hex_to_hash(hash2)
            
            distance = h1 - h2
            max_distance = len(h1.hash.flatten())
            
            return 1 - (distance / max_distance)
        except Exception:
            return 0.0
    
    def _select_best(self, photos: List[dict]) -> dict:
        """Select the best photo to keep from a group."""
        def score(photo):
            sharpness = photo.get("sharpness_score") or 0
            resolution = (photo.get("width") or 0) * (photo.get("height") or 0)
            size = photo.get("size_bytes") or 0
            
            # Normalize scores
            norm_sharpness = min(sharpness / 1000, 1.0) if sharpness else 0
            norm_resolution = min(resolution / (4000 * 3000), 1.0) if resolution else 0
            norm_size = min(size / (10 * 1024 * 1024), 1.0) if size else 0
            
            # Weighted score: sharpness > resolution > size
            return (norm_sharpness * 0.4) + (norm_resolution * 0.4) + (norm_size * 0.2)
        
        return max(photos, key=score)
    
    def _calculate_group_similarity(self, photos: List[dict]) -> float:
        """Calculate average similarity within a group."""
        if len(photos) < 2:
            return 1.0
        
        similarities = []
        for i, p1 in enumerate(photos):
            for p2 in photos[i + 1:]:
                sim = self._compare_photos(p1, p2)
                similarities.append(sim)
        
        return sum(similarities) / len(similarities) if similarities else 1.0
