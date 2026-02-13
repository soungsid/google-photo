import { useState, useEffect, useCallback } from "react";
import { 
  Trash2, 
  RotateCcw, 
  AlertTriangle, 
  Image,
  ChevronLeft,
  ChevronRight
} from "lucide-react";
import { Card, CardContent } from "../components/ui/card";
import { Button } from "../components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../components/ui/alert-dialog";
import { photosApi } from "../services/api";
import Layout from "../components/Layout";
import { format, formatDistanceToNow } from "date-fns";
import { fr } from "date-fns/locale";

const formatBytes = (bytes) => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

export default function TrashPage() {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [showEmptyDialog, setShowEmptyDialog] = useState(false);
  const [selectedPhotos, setSelectedPhotos] = useState(new Set());

  const fetchTrash = useCallback(async () => {
    setLoading(true);
    try {
      const response = await photosApi.getTrash({ page, page_size: 50 });
      setPhotos(response.data.photos);
      setTotalPages(response.data.total_pages);
      setTotal(response.data.total);
    } catch (error) {
      console.error("Error fetching trash:", error);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchTrash();
  }, [fetchTrash]);

  const handleRestore = async (photoId) => {
    try {
      await photosApi.restorePhoto(photoId);
      setPhotos(photos.filter(p => p.id !== photoId));
      setTotal(prev => prev - 1);
    } catch (error) {
      console.error("Error restoring photo:", error);
    }
  };

  const handleDeletePermanently = async (photoId) => {
    try {
      await photosApi.deletePhoto(photoId, true);
      setPhotos(photos.filter(p => p.id !== photoId));
      setTotal(prev => prev - 1);
    } catch (error) {
      console.error("Error deleting photo:", error);
    }
  };

  const handleEmptyTrash = async () => {
    try {
      await photosApi.emptyTrash();
      setPhotos([]);
      setTotal(0);
      setShowEmptyDialog(false);
    } catch (error) {
      console.error("Error emptying trash:", error);
    }
  };

  const toggleSelectPhoto = (photoId) => {
    setSelectedPhotos(prev => {
      const newSet = new Set(prev);
      if (newSet.has(photoId)) {
        newSet.delete(photoId);
      } else {
        newSet.add(photoId);
      }
      return newSet;
    });
  };

  const handleRestoreSelected = async () => {
    for (const photoId of selectedPhotos) {
      await handleRestore(photoId);
    }
    setSelectedPhotos(new Set());
  };

  const totalSize = photos.reduce((sum, p) => sum + (p.size_bytes || 0), 0);

  return (
    <Layout>
      <div className="space-y-6 animate-fade-in" data-testid="trash-page">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Corbeille</h1>
            <p className="text-muted-foreground">
              {total} élément{total !== 1 ? "s" : ""} • {formatBytes(totalSize)}
            </p>
          </div>
          <div className="flex gap-3">
            {selectedPhotos.size > 0 && (
              <Button
                data-testid="restore-selected-btn"
                variant="outline"
                onClick={handleRestoreSelected}
                className="gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                Restaurer ({selectedPhotos.size})
              </Button>
            )}
            {photos.length > 0 && (
              <Button
                data-testid="empty-trash-btn"
                variant="destructive"
                onClick={() => setShowEmptyDialog(true)}
                className="gap-2"
              >
                <Trash2 className="w-4 h-4" />
                Vider la corbeille
              </Button>
            )}
          </div>
        </div>

        {/* Warning Banner */}
        {photos.length > 0 && (
          <Card className="border-amber-500/30 bg-amber-500/5" data-testid="trash-warning">
            <CardContent className="p-4 flex items-center gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-500 flex-shrink-0" />
              <p className="text-sm text-muted-foreground">
                Les photos dans la corbeille seront supprimées définitivement après 30 jours.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Empty State */}
        {!loading && photos.length === 0 && (
          <Card className="border-dashed" data-testid="empty-trash">
            <CardContent className="p-12 text-center">
              <Trash2 className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-xl font-semibold mb-2">Corbeille vide</h3>
              <p className="text-muted-foreground">
                Les photos supprimées apparaîtront ici
              </p>
            </CardContent>
          </Card>
        )}

        {/* Photo Grid */}
        {!loading && photos.length > 0 && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4" data-testid="trash-grid">
            {photos.map((photo) => (
              <div 
                key={photo.id}
                className={`relative group rounded-xl overflow-hidden bg-card border transition-all ${
                  selectedPhotos.has(photo.id) 
                    ? "border-primary ring-2 ring-primary/30" 
                    : "border-border hover:border-primary/30"
                }`}
              >
                {/* Image */}
                <div 
                  className="aspect-square cursor-pointer"
                  onClick={() => toggleSelectPhoto(photo.id)}
                >
                  <img
                    src={photo.thumbnail_path || photo.file_path || `https://images.unsplash.com/photo-1628022577059-488c2c258b45?auto=format&fit=crop&w=300&q=60`}
                    alt={photo.filename}
                    className="w-full h-full object-cover opacity-60"
                  />
                </div>

                {/* Selection checkbox */}
                <div className={`absolute top-2 left-2 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all ${
                  selectedPhotos.has(photo.id)
                    ? "bg-primary border-primary"
                    : "bg-black/50 border-white/50"
                }`}>
                  {selectedPhotos.has(photo.id) && (
                    <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                    </svg>
                  )}
                </div>

                {/* Hover Actions */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-3 translate-y-full group-hover:translate-y-0 transition-transform">
                  <p className="text-xs text-white/80 truncate mb-2">{photo.filename}</p>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="flex-1 h-8 text-xs"
                      onClick={(e) => { e.stopPropagation(); handleRestore(photo.id); }}
                      data-testid={`restore-${photo.id}`}
                    >
                      <RotateCcw className="w-3 h-3 mr-1" />
                      Restaurer
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-8 w-8 p-0"
                      onClick={(e) => { e.stopPropagation(); handleDeletePermanently(photo.id); }}
                      data-testid={`delete-${photo.id}`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                </div>

                {/* Delete Date */}
                {photo.deleted_at && (
                  <div className="absolute top-2 right-2 bg-black/60 px-2 py-1 rounded text-xs text-white/80">
                    {formatDistanceToNow(new Date(photo.deleted_at), { addSuffix: true, locale: fr })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2" data-testid="pagination">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground px-4">
              Page {page} sur {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}

        {/* Empty Trash Dialog */}
        <AlertDialog open={showEmptyDialog} onOpenChange={setShowEmptyDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-destructive" />
                Vider la corbeille
              </AlertDialogTitle>
              <AlertDialogDescription>
                Cette action est irréversible. {total} photo(s) seront supprimées définitivement, 
                libérant {formatBytes(totalSize)} d'espace.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annuler</AlertDialogCancel>
              <AlertDialogAction 
                onClick={handleEmptyTrash}
                className="bg-destructive hover:bg-destructive/90"
              >
                Supprimer définitivement
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Layout>
  );
}
