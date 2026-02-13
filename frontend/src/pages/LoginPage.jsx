import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { GoogleLogin, GoogleOAuthProvider } from "@react-oauth/google";
import { useAuth } from "../context/AuthContext";
import { Camera, Shield, Sparkles, Trash2 } from "lucide-react";
import { Button } from "../components/ui/button";

const GOOGLE_CLIENT_ID = process.env.REACT_APP_GOOGLE_CLIENT_ID || "";

const features = [
  {
    icon: Camera,
    title: "Synchronisation",
    description: "Importez automatiquement vos photos depuis Google Photos"
  },
  {
    icon: Sparkles,
    title: "Détection intelligente",
    description: "Identifiez les doublons grâce à l'analyse perceptuelle"
  },
  {
    icon: Trash2,
    title: "Nettoyage facile",
    description: "Libérez de l'espace en supprimant les photos redondantes"
  },
  {
    icon: Shield,
    title: "Sécurisé",
    description: "Vos données restent privées et protégées"
  }
];

export default function LoginPage() {
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  if (isAuthenticated) {
    navigate("/dashboard");
    return null;
  }

  const handleGoogleSuccess = async (credentialResponse) => {
    setIsLoading(true);
    setError("");
    
    const result = await login(credentialResponse);
    
    if (result.success) {
      navigate("/dashboard");
    } else {
      setError(result.error);
    }
    
    setIsLoading(false);
  };

  const handleGoogleError = () => {
    setError("Erreur lors de la connexion avec Google");
  };

  return (
    <div className="min-h-screen bg-background flex" data-testid="login-page">
      {/* Left side - Hero */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden">
        <div 
          className="absolute inset-0 bg-cover bg-center"
          style={{
            backgroundImage: "url('https://images.unsplash.com/photo-1628022577059-488c2c258b45?auto=format&fit=crop&w=1200&q=80')"
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-background via-background/80 to-transparent" />
        <div className="relative z-10 flex flex-col justify-center p-12">
          <h1 className="text-5xl font-bold tracking-tight mb-4">
            <span className="text-primary">Photo</span>Manager
          </h1>
          <p className="text-xl text-muted-foreground max-w-md">
            Organisez, optimisez et libérez de l'espace dans votre bibliothèque Google Photos
          </p>
        </div>
      </div>

      {/* Right side - Login */}
      <div className="flex-1 flex flex-col justify-center px-8 lg:px-16">
        <div className="w-full max-w-md mx-auto">
          {/* Mobile logo */}
          <div className="lg:hidden mb-8">
            <h1 className="text-4xl font-bold tracking-tight">
              <span className="text-primary">Photo</span>Manager
            </h1>
          </div>

          <div className="mb-8">
            <h2 className="text-3xl font-semibold mb-2">Bienvenue</h2>
            <p className="text-muted-foreground">
              Connectez-vous avec votre compte Google pour commencer
            </p>
          </div>

          {/* Features */}
          <div className="grid grid-cols-2 gap-4 mb-8">
            {features.map((feature, index) => (
              <div 
                key={index}
                className="p-4 rounded-xl bg-card border border-border/50 hover:border-primary/30 transition-colors"
              >
                <feature.icon className="w-6 h-6 text-primary mb-2" />
                <h3 className="font-medium text-sm mb-1">{feature.title}</h3>
                <p className="text-xs text-muted-foreground">{feature.description}</p>
              </div>
            ))}
          </div>

          {/* Google Login */}
          <div className="space-y-4">
            {GOOGLE_CLIENT_ID ? (
              <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
                <div className="flex justify-center">
                  <GoogleLogin
                    onSuccess={handleGoogleSuccess}
                    onError={handleGoogleError}
                    useOneTap
                    theme="filled_black"
                    shape="pill"
                    size="large"
                    text="signin_with"
                    locale="fr"
                  />
                </div>
              </GoogleOAuthProvider>
            ) : (
              <div className="text-center">
                <p className="text-sm text-muted-foreground mb-4">
                  Configuration Google OAuth requise
                </p>
                <Button
                  data-testid="demo-login-btn"
                  onClick={() => {
                    // Demo mode - create mock user
                    localStorage.setItem("token", "demo-token");
                    localStorage.setItem("user", JSON.stringify({
                      id: "demo-user",
                      email: "demo@example.com",
                      name: "Utilisateur Démo",
                      picture: null
                    }));
                    window.location.reload();
                  }}
                  className="w-full rounded-full"
                >
                  Mode Démonstration
                </Button>
              </div>
            )}

            {error && (
              <p className="text-sm text-destructive text-center" data-testid="login-error">
                {error}
              </p>
            )}

            {isLoading && (
              <p className="text-sm text-muted-foreground text-center">
                Connexion en cours...
              </p>
            )}
          </div>

          <p className="mt-8 text-xs text-muted-foreground text-center">
            En vous connectant, vous acceptez nos conditions d'utilisation et notre politique de confidentialité.
          </p>
        </div>
      </div>
    </div>
  );
}
