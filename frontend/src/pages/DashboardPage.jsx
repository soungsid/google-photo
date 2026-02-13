import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { 
  Camera, 
  Image, 
  Video, 
  HardDrive, 
  Copy, 
  Trash2, 
  RefreshCw,
  ArrowRight,
  Play,
  CheckCircle2,
  AlertCircle
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Progress } from "../components/ui/progress";
import { photosApi, syncApi, duplicatesApi } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Layout from "../components/Layout";

const formatBytes = (bytes) => {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
};

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const [duplicateStatus, setDuplicateStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    try {
      const [statsRes, syncRes, dupRes] = await Promise.all([
        photosApi.getStats().catch(() => ({ data: null })),
        syncApi.getStatus().catch(() => ({ data: null })),
        duplicatesApi.getStatus().catch(() => ({ data: null }))
      ]);
      
      setStats(statsRes.data);
      setSyncStatus(syncRes.data);
      setDuplicateStatus(dupRes.data);
    } catch (error) {
      console.error("Error fetching dashboard data:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    
    // Poll for status updates if syncing
    const interval = setInterval(() => {
      if (syncStatus?.status === "syncing" || duplicateStatus?.status === "analyzing") {
        fetchData();
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [syncStatus?.status, duplicateStatus?.status]);

  const handleStartSync = async () => {
    try {
      await syncApi.startSync();
      fetchData();
    } catch (error) {
      console.error("Error starting sync:", error);
    }
  };

  const handleAnalyzeDuplicates = async () => {
    try {
      await duplicatesApi.analyze();
      fetchData();
    } catch (error) {
      console.error("Error analyzing duplicates:", error);
    }
  };

  const statCards = [
    {
      title: "Photos",
      value: stats?.total_photos || 0,
      icon: Image,
      color: "text-blue-500"
    },
    {
      title: "Vidéos",
      value: stats?.total_videos || 0,
      icon: Video,
      color: "text-purple-500"
    },
    {
      title: "Espace utilisé",
      value: formatBytes(stats?.total_size_bytes || 0),
      icon: HardDrive,
      color: "text-emerald-500"
    },
    {
      title: "Doublons détectés",
      value: stats?.duplicates_count || 0,
      icon: Copy,
      color: "text-amber-500"
    },
    {
      title: "Corbeille",
      value: stats?.trash_count || 0,
      icon: Trash2,
      color: "text-red-500"
    }
  ];

  return (
    <Layout>
      <div className="space-y-8 animate-fade-in" data-testid="dashboard">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">
              Bonjour, {user?.name?.split(" ")[0] || "Utilisateur"}
            </h1>
            <p className="text-muted-foreground mt-1">
              Gérez et optimisez votre bibliothèque photo
            </p>
          </div>
          <div className="flex gap-3">
            <Button
              data-testid="sync-btn"
              onClick={handleStartSync}
              disabled={syncStatus?.status === "syncing"}
              className="gap-2"
            >
              <RefreshCw className={`w-4 h-4 ${syncStatus?.status === "syncing" ? "animate-spin" : ""}`} />
              {syncStatus?.status === "syncing" ? "Synchronisation..." : "Synchroniser"}
            </Button>
            <Button
              data-testid="analyze-btn"
              variant="outline"
              onClick={handleAnalyzeDuplicates}
              disabled={duplicateStatus?.status === "analyzing"}
              className="gap-2"
            >
              <Camera className={`w-4 h-4 ${duplicateStatus?.status === "analyzing" ? "animate-pulse" : ""}`} />
              {duplicateStatus?.status === "analyzing" ? "Analyse..." : "Analyser doublons"}
            </Button>
          </div>
        </div>

        {/* Sync Progress */}
        {syncStatus?.status === "syncing" && (
          <Card className="border-primary/30" data-testid="sync-progress">
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
                  <RefreshCw className="w-6 h-6 text-primary animate-spin" />
                </div>
                <div className="flex-1">
                  <h3 className="font-medium">Synchronisation en cours</h3>
                  <p className="text-sm text-muted-foreground">
                    {syncStatus.processed_items} / {syncStatus.total_items || "?"} éléments traités
                  </p>
                  <Progress 
                    value={syncStatus.total_items ? (syncStatus.processed_items / syncStatus.total_items) * 100 : 0} 
                    className="mt-2 h-2"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Sync Completed */}
        {syncStatus?.status === "completed" && (
          <Card className="border-emerald-500/30 bg-emerald-500/5" data-testid="sync-completed">
            <CardContent className="p-4 flex items-center gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              <span className="text-sm">
                Dernière synchronisation terminée - {syncStatus.processed_items} éléments traités
              </span>
            </CardContent>
          </Card>
        )}

        {/* Sync Error */}
        {syncStatus?.status === "error" && (
          <Card className="border-destructive/30 bg-destructive/5" data-testid="sync-error">
            <CardContent className="p-4 flex items-center gap-3">
              <AlertCircle className="w-5 h-5 text-destructive" />
              <span className="text-sm text-destructive">
                Erreur: {syncStatus.error_message}
              </span>
            </CardContent>
          </Card>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4" data-testid="stats-grid">
          {statCards.map((stat, index) => (
            <Card 
              key={index}
              className="hover:border-primary/30 transition-colors cursor-pointer"
              onClick={() => {
                if (stat.title === "Corbeille") navigate("/trash");
                else if (stat.title === "Doublons détectés") navigate("/duplicates");
                else navigate("/gallery");
              }}
            >
              <CardContent className="p-6">
                <div className="flex items-center justify-between mb-2">
                  <stat.icon className={`w-5 h-5 ${stat.color}`} />
                </div>
                <p className="text-2xl font-bold">{stat.value}</p>
                <p className="text-sm text-muted-foreground">{stat.title}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Quick Actions */}
        <div className="grid md:grid-cols-2 gap-6">
          {/* Duplicates Card */}
          <Card 
            className="hover:border-primary/30 transition-all cursor-pointer group"
            onClick={() => navigate("/duplicates")}
            data-testid="duplicates-card"
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Copy className="w-5 h-5 text-amber-500" />
                Gestion des doublons
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground mb-4">
                {duplicateStatus?.groups_found 
                  ? `${duplicateStatus.groups_found} groupe(s) de doublons détectés`
                  : "Analysez vos photos pour détecter les doublons"
                }
              </p>
              <div className="flex items-center text-primary group-hover:gap-2 transition-all">
                <span className="text-sm font-medium">Voir les doublons</span>
                <ArrowRight className="w-4 h-4 ml-1 group-hover:translate-x-1 transition-transform" />
              </div>
            </CardContent>
          </Card>

          {/* Gallery Card */}
          <Card 
            className="hover:border-primary/30 transition-all cursor-pointer group"
            onClick={() => navigate("/gallery")}
            data-testid="gallery-card"
          >
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Image className="w-5 h-5 text-blue-500" />
                Galerie photos
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-muted-foreground mb-4">
                Parcourez et organisez vos {stats?.total_items || 0} photos et vidéos
              </p>
              <div className="flex items-center text-primary group-hover:gap-2 transition-all">
                <span className="text-sm font-medium">Voir la galerie</span>
                <ArrowRight className="w-4 h-4 ml-1 group-hover:translate-x-1 transition-transform" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Getting Started */}
        {stats?.total_items === 0 && (
          <Card className="border-primary/30 bg-primary/5" data-testid="getting-started">
            <CardContent className="p-8 text-center">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
                <Play className="w-8 h-8 text-primary" />
              </div>
              <h3 className="text-xl font-semibold mb-2">Commencez ici</h3>
              <p className="text-muted-foreground mb-6 max-w-md mx-auto">
                Synchronisez vos photos Google pour commencer à analyser et optimiser votre bibliothèque
              </p>
              <Button onClick={handleStartSync} size="lg" className="gap-2">
                <RefreshCw className="w-5 h-5" />
                Lancer la synchronisation
              </Button>
            </CardContent>
          </Card>
        )}
      </div>
    </Layout>
  );
}
