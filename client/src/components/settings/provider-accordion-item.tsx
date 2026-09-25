import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Loader2, Check, X, ExternalLink, Eye, EyeOff } from "lucide-react";
import type { CloudProvider, CloudProviderConfig } from "@/components/cloud-llm-settings";
import { PROVIDER_INFO } from "@/components/cloud-llm-settings";

interface ProviderAccordionItemProps {
  provider: CloudProvider;
  config: CloudProviderConfig;
  testResult: "success" | "error" | null;
  testingProvider: CloudProvider | null;
  showApiKey: boolean;
  onUpdate: (provider: CloudProvider, updates: Partial<CloudProviderConfig>) => void;
  onTestConnection: (provider: CloudProvider) => void;
  onToggleShowApiKey: (provider: CloudProvider) => void;
}

export function ProviderAccordionItem({
  provider,
  config,
  testResult,
  testingProvider,
  showApiKey,
  onUpdate,
  onTestConnection,
  onToggleShowApiKey,
}: ProviderAccordionItemProps) {
  const info = PROVIDER_INFO[provider];
  const Icon = info.icon;

  return (
    <AccordionItem value={provider}>
      <AccordionTrigger className="hover:no-underline">
        <div className="flex items-center gap-3 w-full">
          <Icon className="w-5 h-5" />
          <div className="flex-1 text-left">
            <span className="font-medium">{info.name}</span>
            {config.enabled && (config.apiKey || config.hasApiKey) && (
              <Badge variant="outline" className="ml-2 text-xs">
                {testResult === "success" ? (
                  <Check className="w-3 h-3 mr-1 text-green-500" />
                ) : testResult === "error" ? (
                  <X className="w-3 h-3 mr-1 text-red-500" />
                ) : null}
                Configured
              </Badge>
            )}
          </div>
          <Switch
            checked={config.enabled}
            onCheckedChange={(checked) => onUpdate(provider, { enabled: checked })}
            onClick={(e) => e.stopPropagation()}
            data-testid={`switch-${provider}-enabled`}
          />
        </div>
      </AccordionTrigger>
      <AccordionContent>
        <div className="space-y-4 pt-2">
          <p className="text-sm text-muted-foreground">{info.description}</p>

          <div className="space-y-2">
            <Label htmlFor={`${provider}-api-key`}>API Key</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  id={`${provider}-api-key`}
                  type={showApiKey ? "text" : "password"}
                  value={config.apiKey}
                  onChange={(e) => onUpdate(provider, { apiKey: e.target.value })}
                  placeholder={config.hasApiKey && !config.apiKey ? "Configured — enter a new key to replace" : `Enter your ${info.name} API key`}
                  className="pr-10"
                  data-testid={`input-${provider}-api-key`}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="absolute right-0 top-0 h-full"
                  onClick={() => onToggleShowApiKey(provider)}
                  data-testid={`button-toggle-${provider}-key`}
                >
                  {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </Button>
              </div>
              <Button
                variant="outline"
                onClick={() => onTestConnection(provider)}
                disabled={(!config.apiKey && !config.hasApiKey) || testingProvider === provider}
                data-testid={`button-test-${provider}`}
              >
                {testingProvider === provider ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  "Test"
                )}
              </Button>
            </div>
            {info.docsUrl && (
              <a
                href={info.docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                Get API Key <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {provider === "custom" && (
            <div className="space-y-2">
              <Label htmlFor="custom-base-url">Base URL</Label>
              <Input
                id="custom-base-url"
                value={config.baseUrl || ""}
                onChange={(e) => onUpdate(provider, { baseUrl: e.target.value })}
                placeholder="https://your-api-endpoint.com/v1"
                data-testid="input-custom-base-url"
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor={`${provider}-model`}>Model</Label>
            {info.models.length > 0 ? (
              <Select
                value={config.model || info.models[0]}
                onValueChange={(value) => onUpdate(provider, { model: value })}
              >
                <SelectTrigger data-testid={`select-${provider}-model`}>
                  <SelectValue placeholder="Select a model" />
                </SelectTrigger>
                <SelectContent>
                  {info.models.map((model) => (
                    <SelectItem key={model} value={model}>
                      {model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={`${provider}-model`}
                value={config.model || ""}
                onChange={(e) => onUpdate(provider, { model: e.target.value })}
                placeholder="Enter model name"
                data-testid={`input-${provider}-model`}
              />
            )}
          </div>
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}
