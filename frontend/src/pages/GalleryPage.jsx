import { useState, useEffect, useCallback } from "react";
import { 
  Search, 
  Grid3X3, 
  List, 
  Filter, 
  Image, 
  Video, 
  Calendar,
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  Trash2,
  ZoomIn
} from "lucide-react";
import { Input } from "../components/ui/input";
import { Button } from "../components/ui/button";
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from "../components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuCheckboxItem,
  DropdownMenuTrigger,
} from "../components/ui/dropdown-menu";
import { Calendar as CalendarComponent } from "../components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../components/ui/popover";
import { photosApi } from "../services/api";
import Layout from "../components/Layout";
import PhotoCard from "../components/PhotoCard";
import Lightbox from "../components/Lightbox";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

export default function GalleryPage() {
  const [photos, setPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("grid");
  const [searchQuery, setSearchQuery] = useState("");
  const [mediaType, setMediaType] = useState("");
  const [sortBy, setSortBy] = useState("taken_date");
  const [sortOrder, setSortOrder] = useState("desc");
  const [dateRange, setDateRange] = useState({ from: null, to: null });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);

  const fetchPhotos = useCallback(async () => {
    setLoading(true);
    try {
      const params = {
        page,
        page_size: 50,
        sort_by: sortBy,
        sort_order: sortOrder
      };

      if (searchQuery) params.search = searchQuery;
      if (mediaType) params.media_type = mediaType;
      if (dateRange.from) params.start_date = dateRange.from.toISOString();
      if (dateRange.to) params.end_date = dateRange.to.toISOString();

      const response = await photosApi.getPhotos(params);
      setPhotos(response.data.photos);
      setTotalPages(response.data.total_pages);
      setTotal(response.data.total);
    } catch (error) {
      console.error("Error fetching photos:", error);
    } finally {
      setLoading(false);
    }
  }, [page, searchQuery, mediaType, sortBy, sortOrder, dateRange]);

  useEffect(() => {
    const debounce = setTimeout(fetchPhotos, 300);
    return () => clearTimeout(debounce);
  }, [fetchPhotos]);

  const handleSearch = (e) => {
    setSearchQuery(e.target.value);
    setPage(1);
  };

  const handleDeletePhoto = async (photoId) => {
    try {
      await photosApi.deletePhoto(photoId);
      setPhotos(photos.filter(p => p.id !== photoId));
      setTotal(prev => prev - 1);
    } catch (error) {
      console.error("Error deleting photo:", error);
    }
  };

  const openLightbox = (photo, index) => {
    setSelectedPhoto(photo);
    setSelectedIndex(index);
  };

  const closeLightbox = () => {
    setSelectedPhoto(null);
    setSelectedIndex(-1);
  };

  const navigateLightbox = (direction) => {
    const newIndex = selectedIndex + direction;
    if (newIndex >= 0 && newIndex < photos.length) {
      setSelectedPhoto(photos[newIndex]);
      setSelectedIndex(newIndex);
    }
  };

  const clearFilters = () => {
    setSearchQuery("");
    setMediaType("");
    setDateRange({ from: null, to: null });
    setPage(1);
  };

  const hasFilters = searchQuery || mediaType || dateRange.from || dateRange.to;

  return (
    <Layout>
      <div className="space-y-6 animate-fade-in" data-testid="gallery-page">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Galerie</h1>
              <p className="text-muted-foreground">
                {total} élément{total !== 1 ? "s" : ""} dans votre bibliothèque
              </p>
            </div>
          </div>

          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-3">
            {/* Search */}
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                data-testid="search-input"
                placeholder="Rechercher..."
                value={searchQuery}
                onChange={handleSearch}
                className="pl-10"
              />
            </div>

            {/* Media Type Filter */}
            <Select value={mediaType} onValueChange={(v) => { setMediaType(v); setPage(1); }}>
              <SelectTrigger className="w-[140px]" data-testid="media-type-filter">
                <SelectValue placeholder="Type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Tous</SelectItem>
                <SelectItem value="photo">
                  <span className="flex items-center gap-2">
                    <Image className="w-4 h-4" /> Photos
                  </span>
                </SelectItem>
                <SelectItem value="video">
                  <span className="flex items-center gap-2">
                    <Video className="w-4 h-4" /> Vidéos
                  </span>
                </SelectItem>
              </SelectContent>
            </Select>

            {/* Date Filter */}
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="gap-2" data-testid="date-filter">
                  <Calendar className="w-4 h-4" />
                  {dateRange.from ? (
                    dateRange.to ? (
                      `${format(dateRange.from, "dd/MM/yy")} - ${format(dateRange.to, "dd/MM/yy")}`
                    ) : (
                      format(dateRange.from, "dd/MM/yyyy")
                    )
                  ) : (
                    "Date"
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <CalendarComponent
                  mode="range"
                  selected={dateRange}
                  onSelect={(range) => { setDateRange(range || { from: null, to: null }); setPage(1); }}
                  locale={fr}
                />
              </PopoverContent>
            </Popover>

            {/* Sort */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-2" data-testid="sort-filter">
                  <Filter className="w-4 h-4" />
                  Trier
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuCheckboxItem
                  checked={sortBy === "taken_date"}
                  onCheckedChange={() => { setSortBy("taken_date"); setPage(1); }}
                >
                  Par date
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={sortBy === "filename"}
                  onCheckedChange={() => { setSortBy("filename"); setPage(1); }}
                >
                  Par nom
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={sortBy === "size_bytes"}
                  onCheckedChange={() => { setSortBy("size_bytes"); setPage(1); }}
                >
                  Par taille
                </DropdownMenuCheckboxItem>
                <DropdownMenuCheckboxItem
                  checked={sortOrder === "desc"}
                  onCheckedChange={() => { setSortOrder(sortOrder === "desc" ? "asc" : "desc"); setPage(1); }}
                >
                  {sortOrder === "desc" ? "Décroissant" : "Croissant"}
                </DropdownMenuCheckboxItem>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Clear Filters */}
            {hasFilters && (
              <Button 
                variant="ghost" 
                size="sm" 
                onClick={clearFilters}
                className="text-muted-foreground"
                data-testid="clear-filters"
              >
                <X className="w-4 h-4 mr-1" />
                Effacer
              </Button>
            )}

            {/* View Toggle */}
            <div className="flex items-center gap-1 ml-auto border rounded-lg p-1">
              <Button
                variant={viewMode === "grid" ? "secondary" : "ghost"}
                size="icon"
                className="h-8 w-8"
                onClick={() => setViewMode("grid")}
                data-testid="grid-view-btn"
              >
                <Grid3X3 className="w-4 h-4" />
              </Button>
              <Button
                variant={viewMode === "list" ? "secondary" : "ghost"}
                size="icon"
                className="h-8 w-8"
                onClick={() => setViewMode("list")}
                data-testid="list-view-btn"
              >
                <List className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Photo Grid/List */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {[...Array(12)].map((_, i) => (
              <div key={i} className="aspect-square bg-card rounded-xl animate-pulse" />
            ))}
          </div>
        ) : photos.length === 0 ? (
          <div className="text-center py-16" data-testid="no-photos">
            <Image className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-xl font-semibold mb-2">Aucune photo</h3>
            <p className="text-muted-foreground">
              {hasFilters 
                ? "Aucun résultat pour ces filtres" 
                : "Synchronisez vos photos Google pour commencer"
              }
            </p>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4" data-testid="photo-grid">
            {photos.map((photo, index) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                onClick={() => openLightbox(photo, index)}
                onDelete={() => handleDeletePhoto(photo.id)}
              />
            ))}
          </div>
        ) : (
          <div className="space-y-2" data-testid="photo-list">
            {photos.map((photo, index) => (
              <div 
                key={photo.id}
                className="flex items-center gap-4 p-3 bg-card rounded-lg hover:bg-card/80 transition-colors cursor-pointer"
                onClick={() => openLightbox(photo, index)}
              >
                <div className="w-16 h-16 rounded-md overflow-hidden bg-secondary flex-shrink-0">
                  <img
                    src={photo.thumbnail_path || photo.file_path || `https://images.unsplash.com/photo-1628022577059-488c2c258b45?auto=format&fit=crop&w=100&q=60`}
                    alt={photo.filename}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium truncate">{photo.filename}</p>
                  <p className="text-sm text-muted-foreground">
                    {photo.taken_date 
                      ? format(new Date(photo.taken_date), "dd MMM yyyy", { locale: fr })
                      : "Date inconnue"
                    }
                    {" • "}
                    {(photo.size_bytes / 1024 / 1024).toFixed(2)} MB
                    {photo.width && photo.height && ` • ${photo.width}×${photo.height}`}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={(e) => { e.stopPropagation(); openLightbox(photo, index); }}
                  >
                    <ZoomIn className="w-4 h-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={(e) => { e.stopPropagation(); handleDeletePhoto(photo.id); }}
                  >
                    <Trash2 className="w-4 h-4 text-destructive" />
                  </Button>
                </div>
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

        {/* Lightbox */}
        {selectedPhoto && (
          <Lightbox
            photo={selectedPhoto}
            onClose={closeLightbox}
            onPrev={() => navigateLightbox(-1)}
            onNext={() => navigateLightbox(1)}
            hasPrev={selectedIndex > 0}
            hasNext={selectedIndex < photos.length - 1}
            onDelete={() => {
              handleDeletePhoto(selectedPhoto.id);
              closeLightbox();
            }}
          />
        )}
      </div>
    </Layout>
  );
}
