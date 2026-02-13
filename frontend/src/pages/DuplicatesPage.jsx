import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { 
  Copy, 
  Trash2, 
  Check, 
  X, 
  ChevronLeft, 
  ChevronRight,
  Sparkles,
  AlertTriangle,
  RefreshCw,
  HardDrive,
  Image
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Progress } from "../components/ui/progress";
import { Badge } from "../components/ui/badge";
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
import { duplicatesApi } from "../services/api";
import Layout from "../components/Layout";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

const formatBytes = (bytes) => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

export default function DuplicatesPage() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [analysisStatus, setAnalysisStatus] = useState(null);
  const [totalGroups, setTotalGroups] = useState(0);
  const [totalDuplicates, setTotalDuplicates] = useState(0);
  const [spaceSaveable, setSpaceSaveable] = useState(0);
  const [currentGroupIndex, setCurrentGroupIndex] = useState(0);
  const [selectedToKeep, setSelectedToKeep] = useState({});
  const [showCleanupDialog, setShowCleanupDialog] = useState(false);
  const [page, setPage] = useState(1);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, groupsRes] = await Promise.all([
        duplicatesApi.getStatus(),
        duplicatesApi.getGroups({ page, page_size: 20 })
      ]);

      setAnalysisStatus(statusRes.data);
      setGroups(groupsRes.data.groups);
      setTotalGroups(groupsRes.data.total_groups);
      setTotalDuplicates(groupsRes.data.total_duplicates);
      setSpaceSaveable(groupsRes.data.space_saveable_bytes);

      // Initialize selected to keep with suggestions
      const initialSelected = {};
      groupsRes.data.groups.forEach(group => {
        initialSelected[group.id] = group.suggested_keep_id;
      });
      setSelectedToKeep(initialSelected);
    } catch (error) {
      console.error("Error fetching duplicates:", error);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Poll for analysis status
  useEffect(() => {
    let interval;
    if (analysisStatus?.status === "analyzing") {
      interval = setInterval(async () => {
        const res = await duplicatesApi.getStatus();
        setAnalysisStatus(res.data);
        if (res.data.status === "completed") {
          fetchData();
        }
      }, 2000);
    }
    return () => clearInterval(interval);
  }, [analysisStatus?.status, fetchData]);

  const handleAnalyze = async () => {
    try {
      await duplicatesApi.analyze(0.85);
      const res = await duplicatesApi.getStatus();
      setAnalysisStatus(res.data);
    } catch (error) {
      console.error("Error starting analysis:", error);
    }
  };

  const handleSelectToKeep = (groupId, photoId) => {
    setSelectedToKeep(prev => ({ ...prev, [groupId]: photoId }));
  };

  const handleCleanupGroup = async (groupId) => {
    try {
      const keepId = selectedToKeep[groupId];
      await duplicatesApi.cleanup({ keep_photo_ids: [keepId] });
      setGroups(groups.filter(g => g.id !== groupId));
      setTotalGroups(prev => prev - 1);
    } catch (error) {
      console.error("Error cleaning up group:", error);
    }
  };

  const handleDismissGroup = async (groupId) => {
    try {
      await duplicatesApi.dismissGroup(groupId);
      setGroups(groups.filter(g => g.id !== groupId));
      setTotalGroups(prev => prev - 1);
    } catch (error) {
      console.error("Error dismissing group:", error);
    }
  };

  const handleCleanupAll = async () => {
    try {
      const keepIds = Object.values(selectedToKeep);
      await duplicatesApi.cleanup({ keep_photo_ids: keepIds });
      fetchData();
      setShowCleanupDialog(false);
    } catch (error) {
      console.error("Error cleaning up all:", error);
    }
  };

  const currentGroup = groups[currentGroupIndex];

  return (
    <Layout>
      <div className="space-y-6 animate-fade-in" data-testid="duplicates-page">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">Doublons</h1>
            <p className="text-muted-foreground">
              Détectez et supprimez les photos similaires
            </p>
          </div>
          <div className="flex gap-3">
            <Button
              data-testid="analyze-btn"
              onClick={handleAnalyze}
              disabled={analysisStatus?.status === "analyzing"}
              className="gap-2"
            >
              <Sparkles className={`w-4 h-4 ${analysisStatus?.status === "analyzing" ? "animate-pulse" : ""}`} />
              {analysisStatus?.status === "analyzing" ? "Analyse..." : "Analyser"}
            </Button>
            {groups.length > 0 && (
              <Button
                data-testid="cleanup-all-btn"
                variant="destructive"
                onClick={() => setShowCleanupDialog(true)}
                className="gap-2"
              >
                <Trash2 className="w-4 h-4" />
                Nettoyer tout
              </Button>
            )}
          </div>
        </div>

        {/* Analysis Progress */}
        {analysisStatus?.status === "analyzing" && (
          <Card className="border-primary/30" data-testid="analysis-progress">
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                  <RefreshCw className="w-6 h-6 text-primary animate-spin" />
                </div>
                <div className="flex-1">
                  <h3 className="font-medium">Analyse en cours</h3>
                  <p className="text-sm text-muted-foreground">
                    Comparaison des photos avec hash perceptuel...
                  </p>
                  <Progress value={50} className="mt-2 h-2" />
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Stats Cards */}
        {!loading && totalGroups > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4" data-testid="stats-cards">
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center gap-3">
                  <Copy className="w-8 h-8 text-amber-500" />
                  <div>
                    <p className="text-2xl font-bold">{totalGroups}</p>
                    <p className="text-sm text-muted-foreground">Groupes de doublons</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6">
                <div className="flex items-center gap-3">
                  <Image className="w-8 h-8 text-blue-500" />
                  <div>
                    <p className="text-2xl font-bold">{totalDuplicates}</p>
                    <p className="text-sm text-muted-foreground">Photos à supprimer</p>
                  </div>
                </div>
              </CardContent>
            </Card>
            <Card className="border-emerald-500/30 bg-emerald-500/5">
              <CardContent className="p-6">
                <div className="flex items-center gap-3">
                  <HardDrive className="w-8 h-8 text-emerald-500" />
                  <div>
                    <p className="text-2xl font-bold">{formatBytes(spaceSaveable)}</p>
                    <p className="text-sm text-muted-foreground">Espace libérable</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* No Duplicates */}
        {!loading && groups.length === 0 && (
          <Card className="border-dashed" data-testid="no-duplicates">
            <CardContent className="p-12 text-center">
              <Copy className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-xl font-semibold mb-2">Aucun doublon détecté</h3>
              <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                {analysisStatus?.status === "completed" 
                  ? "Votre bibliothèque est bien organisée !" 
                  : "Lancez une analyse pour détecter les photos similaires"
                }
              </p>
              {analysisStatus?.status !== "completed" && (
                <Button onClick={handleAnalyze} className="gap-2">
                  <Sparkles className="w-4 h-4" />
                  Lancer l'analyse
                </Button>
              )}
            </CardContent>
          </Card>
        )}

        {/* Duplicate Groups */}
        {!loading && groups.length > 0 && (
          <div className="space-y-6">
            {/* Navigation */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentGroupIndex(i => Math.max(0, i - 1))}
                  disabled={currentGroupIndex === 0}
                  data-testid="prev-group-btn"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <span className="text-sm text-muted-foreground px-2">
                  Groupe {currentGroupIndex + 1} / {groups.length}
                </span>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => setCurrentGroupIndex(i => Math.min(groups.length - 1, i + 1))}
                  disabled={currentGroupIndex === groups.length - 1}
                  data-testid="next-group-btn"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDismissGroup(currentGroup.id)}
                  className="text-muted-foreground"
                  data-testid="dismiss-group-btn"
                >
                  <X className="w-4 h-4 mr-1" />
                  Ignorer ce groupe
                </Button>
                <Button
                  onClick={() => handleCleanupGroup(currentGroup.id)}
                  className="gap-2"
                  data-testid="cleanup-group-btn"
                >
                  <Trash2 className="w-4 h-4" />
                  Supprimer les doublons
                </Button>
              </div>
            </div>

            {/* Comparison View */}
            {currentGroup && (
              <Card data-testid="comparison-view">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2">
                      <Copy className="w-5 h-5 text-amber-500" />
                      {currentGroup.photos.length} photos similaires
                    </CardTitle>
                    <Badge variant="secondary">
                      Similarité: {Math.round(currentGroup.similarity_score * 100)}%
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                    {currentGroup.photos.map((photo, index) => {
                      const isSelected = selectedToKeep[currentGroup.id] === photo.id;
                      const isSuggested = currentGroup.suggested_keep_id === photo.id;
                      
                      return (
                        <div
                          key={photo.id}
                          className={`relative rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                            isSelected 
                              ? "border-primary ring-2 ring-primary/30" 
                              : "border-border hover:border-primary/50"
                          }`}
                          onClick={() => handleSelectToKeep(currentGroup.id, photo.id)}
                          data-testid={`photo-${index}`}
                        >
                          {/* Image */}
                          <div className="aspect-square bg-secondary">
                            <img
                              src={photo.thumbnail_path || photo.file_path || `https://images.unsplash.com/photo-1628022577059-488c2c258b45?auto=format&fit=crop&w=400&q=80`}
                              alt={photo.filename}
                              className="w-full h-full object-cover"
                            />
                          </div>

                          {/* Selection Indicator */}
                          <div className={`absolute top-3 right-3 w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                            isSelected 
                              ? "bg-primary text-primary-foreground" 
                              : "bg-black/50 text-white"
                          }`}>
                            {isSelected ? <Check className="w-5 h-5" /> : <span className="text-sm">{index + 1}</span>}
                          </div>

                          {/* Badges */}
                          <div className="absolute top-3 left-3 flex flex-col gap-1">
                            {isSuggested && (
                              <Badge className="bg-emerald-500 hover:bg-emerald-500">
                                <Sparkles className="w-3 h-3 mr-1" />
                                Recommandé
                              </Badge>
                            )}
                            {isSelected && (
                              <Badge variant="default">
                                <Check className="w-3 h-3 mr-1" />
                                À conserver
                              </Badge>
                            )}
                          </div>

                          {/* Metadata */}
                          <div className="p-4 bg-card/95">
                            <p className="font-medium text-sm truncate mb-2">{photo.filename}</p>
                            <div className="space-y-1 text-xs text-muted-foreground">
                              <div className="flex justify-between">
                                <span>Résolution</span>
                                <span>{photo.width}×{photo.height}</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Taille</span>
                                <span>{formatBytes(photo.size_bytes)}</span>
                              </div>
                              {photo.sharpness_score && (
                                <div className="flex justify-between">
                                  <span>Netteté</span>
                                  <span>{Math.round(photo.sharpness_score)}</span>
                                </div>
                              )}
                              {photo.taken_date && (
                                <div className="flex justify-between">
                                  <span>Date</span>
                                  <span>{format(new Date(photo.taken_date), "dd/MM/yy", { locale: fr })}</span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Delete overlay for non-selected */}
                          {!isSelected && (
                            <div className="absolute inset-0 bg-destructive/10 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                              <div className="bg-destructive/90 text-destructive-foreground px-3 py-2 rounded-full text-sm font-medium">
                                <Trash2 className="w-4 h-4 inline mr-1" />
                                Sera supprimé
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Reason */}
                  {currentGroup.reason && (
                    <div className="mt-6 p-4 bg-secondary/50 rounded-lg">
                      <p className="text-sm">
                        <span className="font-medium text-primary">Suggestion:</span>{" "}
                        <span className="text-muted-foreground">{currentGroup.reason}</span>
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        )}

        {/* Cleanup All Dialog */}
        <AlertDialog open={showCleanupDialog} onOpenChange={setShowCleanupDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-amber-500" />
                Confirmer le nettoyage
              </AlertDialogTitle>
              <AlertDialogDescription>
                Cette action va déplacer {totalDuplicates} photo(s) vers la corbeille, 
                libérant {formatBytes(spaceSaveable)} d'espace.
                <br /><br />
                Les photos seront conservées dans la corbeille pendant 30 jours avant suppression définitive.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annuler</AlertDialogCancel>
              <AlertDialogAction onClick={handleCleanupAll} className="bg-destructive hover:bg-destructive/90">
                Confirmer
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Layout>
  );
}
