import { useEffect, useCallback } from "react";
import { 
  X, 
  ChevronLeft, 
  ChevronRight, 
  Download, 
  Trash2,
  Info
} from "lucide-react";
import { Button } from "./ui/button";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

const formatBytes = (bytes) => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

const Lightbox = ({ 
  photo, 
  onClose, 
  onPrev, 
  onNext, 
  hasPrev, 
  hasNext,
  onDelete 
}) => {
  // Keyboard navigation
  const handleKeyDown = useCallback((e) => {
    switch (e.key) {
      case "Escape":
        onClose();
        break;
      case "ArrowLeft":
        if (hasPrev) onPrev();
        break;
      case "ArrowRight":
        if (hasNext) onNext();
        break;
      default:
        break;
    }
  }, [onClose, onPrev, onNext, hasPrev, hasNext]);

  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [handleKeyDown]);

  const imageSrc = photo.file_path || photo.thumbnail_path || 
    `https://images.unsplash.com/photo-1628022577059-488c2c258b45?auto=format&fit=crop&w=1200&q=80`;

  return (
    <div 
      className="lightbox"
      onClick={onClose}
      data-testid="lightbox"
    >
      {/* Close button */}
      <Button
        variant="ghost"
        size="icon"
        className="absolute top-4 right-4 z-10 h-10 w-10 bg-black/50 hover:bg-black/70 text-white"
        onClick={onClose}
        data-testid="lightbox-close"
      >
        <X className="w-5 h-5" />
      </Button>

      {/* Navigation - Previous */}
      {hasPrev && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute left-4 top-1/2 -translate-y-1/2 z-10 h-12 w-12 bg-black/50 hover:bg-black/70 text-white"
          onClick={(e) => { e.stopPropagation(); onPrev(); }}
          data-testid="lightbox-prev"
        >
          <ChevronLeft className="w-6 h-6" />
        </Button>
      )}

      {/* Navigation - Next */}
      {hasNext && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-4 top-1/2 -translate-y-1/2 z-10 h-12 w-12 bg-black/50 hover:bg-black/70 text-white"
          onClick={(e) => { e.stopPropagation(); onNext(); }}
          data-testid="lightbox-next"
        >
          <ChevronRight className="w-6 h-6" />
        </Button>
      )}

      {/* Image */}
      <div 
        className="relative max-w-[90vw] max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={imageSrc}
          alt={photo.filename}
          className="max-h-[85vh] max-w-[90vw] object-contain rounded-lg"
        />
      </div>

      {/* Bottom bar */}
      <div 
        className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="max-w-4xl mx-auto flex items-end justify-between">
          {/* Info */}
          <div className="text-white">
            <p className="font-medium text-lg mb-1">{photo.filename}</p>
            <div className="flex items-center gap-4 text-sm text-white/70">
              {photo.taken_date && (
                <span>
                  {format(new Date(photo.taken_date), "dd MMMM yyyy 'à' HH:mm", { locale: fr })}
                </span>
              )}
              <span>{formatBytes(photo.size_bytes)}</span>
              {photo.width && photo.height && (
                <span>{photo.width} × {photo.height}</span>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 bg-white/10 hover:bg-white/20 text-white"
              onClick={() => {
                // Download functionality would go here
                window.open(imageSrc, "_blank");
              }}
              data-testid="lightbox-download"
            >
              <Download className="w-5 h-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-10 w-10 bg-white/10 hover:bg-destructive text-white"
              onClick={onDelete}
              data-testid="lightbox-delete"
            >
              <Trash2 className="w-5 h-5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Lightbox;
