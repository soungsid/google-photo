import { useState } from "react";
import { Trash2, ZoomIn, Video, Image as ImageIcon } from "lucide-react";
import { Button } from "./ui/button";

const PhotoCard = ({ photo, onClick, onDelete }) => {
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);

  const isVideo = photo.mime_type?.startsWith("video/");
  
  // Use placeholder image for demo
  const imageSrc = photo.thumbnail_path || photo.file_path || 
    `https://images.unsplash.com/photo-1628022577059-488c2c258b45?auto=format&fit=crop&w=400&q=80`;

  return (
    <div 
      className="photo-card group relative aspect-square bg-card border border-border/50 cursor-pointer"
      data-testid={`photo-card-${photo.id}`}
    >
      {/* Loading skeleton */}
      {!imageLoaded && !imageError && (
        <div className="absolute inset-0 bg-secondary animate-pulse" />
      )}

      {/* Image */}
      <img
        src={imageSrc}
        alt={photo.filename}
        className={`w-full h-full object-cover transition-opacity duration-300 ${
          imageLoaded ? "opacity-100" : "opacity-0"
        }`}
        onLoad={() => setImageLoaded(true)}
        onError={() => {
          setImageError(true);
          setImageLoaded(true);
        }}
        loading="lazy"
      />

      {/* Error state */}
      {imageError && (
        <div className="absolute inset-0 flex items-center justify-center bg-secondary">
          <ImageIcon className="w-8 h-8 text-muted-foreground" />
        </div>
      )}

      {/* Video indicator */}
      {isVideo && (
        <div className="absolute top-2 right-2 bg-black/60 p-1.5 rounded-full">
          <Video className="w-4 h-4 text-white" />
        </div>
      )}

      {/* Hover overlay */}
      <div className="overlay absolute inset-0 flex items-end justify-between p-3">
        <p className="text-white text-sm font-medium truncate max-w-[70%]">
          {photo.filename}
        </p>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 bg-white/10 hover:bg-white/20 text-white"
            onClick={(e) => {
              e.stopPropagation();
              onClick && onClick();
            }}
            data-testid={`zoom-${photo.id}`}
          >
            <ZoomIn className="w-4 h-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 bg-white/10 hover:bg-destructive text-white"
            onClick={(e) => {
              e.stopPropagation();
              onDelete && onDelete();
            }}
            data-testid={`delete-${photo.id}`}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Click area */}
      <div 
        className="absolute inset-0"
        onClick={onClick}
      />
    </div>
  );
};

export default PhotoCard;
