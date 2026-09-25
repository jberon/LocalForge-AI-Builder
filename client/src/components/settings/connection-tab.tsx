import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Wifi, WifiOff, Loader2, Check, Figma, Eye, EyeOff, Trash2 } from "lucide-react";
import type { LLMSettings } from "@shared/schema";

const FIGMA_TOKEN_KEY = "localforge-figma-token";

interface ConnectionTabProps {
  settings: LLMSettings;
  setSettings: (updater: (s: LLMSettings) => LLMSettings) => void;
  isConnected: boolean | null;
  loadedModel: string | null;
  isChecking: boolean;
  checkConnection: () => void;
  saveConnectionSettings: () => void;
}

export function ConnectionTab({
  settings,
  setSettings,
  isConnected,
  loadedModel,
  isChecking,
  checkConnection,
  saveConnectionSettings,
}: ConnectionTabProps) {
  return (
    <div className="space-y-4" data-testid="section-connection">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wifi className="w-4 h-4" />
            LM Studio Connection
          </CardTitle>
          <CardDescription>
            Connect to your local LM Studio server for AI-powered code generation.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="p-3 rounded-md bg-muted/50 border text-sm space-y-2">
            <p className="font-medium">Quick Setup:</p>
            <ol className="list-decimal list-inside space-y-1 text-muted-foreground text-xs">
              <li>Open LM Studio and go to the <strong>Developer</strong> tab</li>
              <li>Make sure <strong>Status: Running</strong> is enabled</li>
              <li>Copy the URL shown under "Reachable at:" (usually http://127.0.0.1:1234)</li>
              <li>Paste it below and add <strong>/v1</strong> at the end</li>
            </ol>
          </div>

          <div className="space-y-2">
            <Label htmlFor="settings-endpoint">Server URL</Label>
            <Input
              id="settings-endpoint"
              value={settings.endpoint}
              onChange={(e) => setSettings(s => ({ ...s, endpoint: e.target.value }))}
              placeholder="http://127.0.0.1:1234/v1"
              className="font-mono text-sm"
              data-testid="input-settings-endpoint"
            />
            <p className="text-xs text-muted-foreground">
              Copy from LM Studio's "Reachable at:" and add <strong>/v1</strong>
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="settings-model">Model</Label>
            <Input
              id="settings-model"
              value={settings.model}
              onChange={(e) => setSettings(s => ({ ...s, model: e.target.value }))}
              placeholder="Auto (uses first loaded model)"
              className="font-mono text-sm"
              data-testid="input-settings-model"
            />
            <p className="text-xs text-muted-foreground">
              Leave empty to auto-detect the loaded model, or enter a specific model identifier.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="settings-temperature">Temperature</Label>
              <span className="text-xs text-muted-foreground font-mono" data-testid="text-connection-temperature">{settings.temperature.toFixed(1)}</span>
            </div>
            <Slider
              id="settings-temperature"
              value={[settings.temperature]}
              onValueChange={([v]) => setSettings(s => ({ ...s, temperature: v }))}
              min={0}
              max={1}
              step={0.1}
              data-testid="slider-connection-temperature"
            />
            <p className="text-xs text-muted-foreground">
              Lower values produce more focused output. Higher values increase creativity.
            </p>
          </div>

          <Separator />

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className={`w-2.5 h-2.5 rounded-full ${isConnected ? 'bg-green-500' : 'bg-red-500'}`} />
              <div className="min-w-0">
                <p className="text-sm font-medium" data-testid="text-connection-status">
                  {isConnected ? "Connected" : "Not Connected"}
                </p>
                {isConnected && loadedModel && (
                  <p className="text-xs text-muted-foreground break-words [overflow-wrap:anywhere]" data-testid="text-loaded-model">
                    Model: {loadedModel}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={() => checkConnection()}
                disabled={isChecking}
                data-testid="button-test-connection"
              >
                {isChecking ? (
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                ) : isConnected ? (
                  <Check className="w-4 h-4 mr-2 text-green-500" />
                ) : (
                  <WifiOff className="w-4 h-4 mr-2" />
                )}
                Test Connection
              </Button>
              <Button onClick={saveConnectionSettings} data-testid="button-save-connection">
                Save
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <FigmaTokenCard />
    </div>
  );
}

function FigmaTokenCard() {
  const [token, setToken] = useState(localStorage.getItem(FIGMA_TOKEN_KEY) || "");
  const [showToken, setShowToken] = useState(false);
  const [saved, setSaved] = useState(!!localStorage.getItem(FIGMA_TOKEN_KEY));

  const handleSave = () => {
    if (token.trim()) {
      localStorage.setItem(FIGMA_TOKEN_KEY, token.trim());
      setSaved(true);
    }
  };

  const handleRemove = () => {
    localStorage.removeItem(FIGMA_TOKEN_KEY);
    setToken("");
    setSaved(false);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Figma className="w-4 h-4" />
          Figma Integration
        </CardTitle>
        <CardDescription>
          Connect your Figma account to import designs directly.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="figma-token">Personal Access Token</Label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Input
                id="figma-token"
                type={showToken ? "text" : "password"}
                value={token}
                onChange={(e) => { setToken(e.target.value); setSaved(false); }}
                placeholder="figd_..."
                className="font-mono text-sm pr-10"
                data-testid="input-figma-token"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
                onClick={() => setShowToken(!showToken)}
                data-testid="button-toggle-figma-token"
              >
                {showToken ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </Button>
            </div>
            {saved && (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleRemove}
                className="text-destructive hover:text-destructive"
                data-testid="button-remove-figma-token"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Generate a token at <span className="font-medium">Figma &gt; Settings &gt; Personal access tokens</span>. The token is stored locally in your browser.
          </p>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`w-2 h-2 rounded-full ${saved && token ? "bg-green-500" : "bg-muted-foreground/40"}`} />
            <span className="text-xs text-muted-foreground">
              {saved && token ? "Token configured" : "Not configured"}
            </span>
          </div>
          <Button
            onClick={handleSave}
            disabled={!token.trim() || saved}
            size="sm"
            data-testid="button-save-figma-token"
          >
            {saved ? (
              <>
                <Check className="w-3.5 h-3.5 mr-1.5" />
                Saved
              </>
            ) : (
              "Save Token"
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
