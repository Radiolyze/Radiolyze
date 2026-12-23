import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff, Activity, AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/services/apiClient";
import { authClient } from "@/services/authClient";
import { logger } from "@/lib/logger";

export default function Login() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [shaking, setShaking] = useState(false);
  const [loading, setLoading] = useState(false);

  const triggerShake = () => {
    setShaking(true);
    setTimeout(() => setShaking(false), 400);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      await authClient.login({ username, password });
      navigate("/");
    } catch (err) {
      logger.debug("[Login] Login attempt failed", err);
      const isLimited = err instanceof ApiError && err.status === 429;
      setError(t(isLimited ? "auth.tooManyAttempts" : "auth.invalidCredentials"));
      triggerShake();
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-background">
      <div className="w-full max-w-sm animate-scale-in">
        {/* Logo */}
        <div className="text-center mb-8 space-y-3">
          <div
            className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 border border-primary/20 mb-2"
            style={{ boxShadow: "0 0 32px hsl(189 100% 50% / 0.2)" }}
          >
            <Activity className="h-8 w-8 text-primary" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight bg-linear-to-br from-foreground to-foreground/70 bg-clip-text">
            Radiolyze
          </h1>
          <p className="text-sm text-muted-foreground">{t("auth.loginPrompt")}</p>
        </div>

        {/* Card */}
        <div className="p-8 space-y-5 rounded-xl border border-border bg-card shadow-xl">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="username" className="text-sm font-medium">
                {t("auth.username")}
              </label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                // eslint-disable-next-line jsx-a11y/no-autofocus -- intentional: focuses the username field on the login page
                autoFocus
                required
                disabled={loading}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="password" className="text-sm font-medium">
                {t("auth.password")}
              </label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  disabled={loading}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  tabIndex={-1}
                  aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                className={`flex items-center gap-2 text-sm text-destructive ${shaking ? "animate-shake" : ""}`}
              >
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" className="w-full gap-2" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {loading ? t("auth.loggingIn") : t("auth.login")}
            </Button>
          </form>

          {import.meta.env.DEV && (
            <p className="text-xs text-center text-muted-foreground/50">Dev: admin / admin</p>
          )}
        </div>
      </div>
    </div>
  );
}
