import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Package,
  Rocket,
  FolderOpen,
  Container,
  Cloud,
  Smartphone,
} from "lucide-react";
import type { PublishingPanelProps, BuildConfig } from "./publishing/types";
import { PackageTab } from "./publishing/package-tab";
import { DockerTab } from "./publishing/docker-tab";
import { DeployTab } from "./publishing/deploy-tab";
import { NativeTab } from "./publishing/native-tab";
import { usePublicDemo } from "@/hooks/use-public-demo";

export type { GeneratedFile, PublishingPanelProps } from "./publishing/types";

export function PublishingPanel({ projectId, projectName, generatedFiles, isFullStack }: PublishingPanelProps) {
  const [activeTab, setActiveTab] = useState<"package" | "docker" | "deploy" | "native">("package");
  const { isBlocked } = usePublicDemo();
  const showNative = !isBlocked("native-export");
  const showDeploy = !isBlocked("deploy");
  const tabCount = 2 + (showNative ? 1 : 0) + (showDeploy ? 1 : 0);
  const [buildConfig, setBuildConfig] = useState<BuildConfig>({
    target: "standalone",
    includeDocker: true,
    includeCICD: false,
    includeTests: false,
    includeEnvTemplate: true,
  });

  const safeName = projectName.toLowerCase().replace(/[^a-z0-9]/g, "_");
  const fileCount = generatedFiles.length;
  const totalSize = generatedFiles.reduce((acc, f) => acc + f.content.length, 0);
  const sizeKB = Math.round(totalSize / 1024);

  return (
    <div className="h-full flex flex-col">
      <div className="p-4 border-b">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-md bg-primary/10">
            <Rocket className="h-5 w-5 text-primary" />
          </div>
          <div className="flex-1">
            <h3 className="font-semibold">Publish & Package</h3>
            <p className="text-sm text-muted-foreground">
              Download, deploy, or containerize your project
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="secondary">
              <FolderOpen className="h-3 w-3 mr-1" />
              {fileCount} files
            </Badge>
            <Badge variant="secondary">
              ~{sizeKB} KB
            </Badge>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-hidden">
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)} className="h-full flex flex-col">
          <div className="px-4 pt-2">
            <TabsList className={`grid w-full ${tabCount === 4 ? "grid-cols-4" : tabCount === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
              <TabsTrigger value="package" data-testid="tab-package">
                <Package className="h-4 w-4 mr-2" />
                Package
              </TabsTrigger>
              {showNative && (
                <TabsTrigger value="native" data-testid="tab-native">
                  <Smartphone className="h-4 w-4 mr-2" />
                  Native
                </TabsTrigger>
              )}
              <TabsTrigger value="docker" data-testid="tab-docker">
                <Container className="h-4 w-4 mr-2" />
                Docker
              </TabsTrigger>
              {showDeploy && (
                <TabsTrigger value="deploy" data-testid="tab-deploy">
                  <Cloud className="h-4 w-4 mr-2" />
                  Deploy
                </TabsTrigger>
              )}
            </TabsList>
          </div>

          <ScrollArea className="flex-1">
            <div className="p-4 space-y-4">
              <TabsContent value="package" className="m-0">
                <PackageTab
                  projectId={projectId}
                  safeName={safeName}
                  fileCount={fileCount}
                  sizeKB={sizeKB}
                  isFullStack={isFullStack}
                  generatedFiles={generatedFiles}
                  buildConfig={buildConfig}
                  setBuildConfig={setBuildConfig}
                />
              </TabsContent>

              <TabsContent value="native" className="m-0">
                <NativeTab
                  projectId={projectId}
                  projectName={projectName}
                  hasFiles={fileCount > 0}
                />
              </TabsContent>

              <TabsContent value="docker" className="m-0">
                <DockerTab
                  safeName={safeName}
                  projectName={projectName}
                  isFullStack={isFullStack}
                />
              </TabsContent>

              <TabsContent value="deploy" className="m-0">
                <DeployTab
                  projectId={projectId}
                  projectName={projectName}
                  hasFiles={fileCount > 0}
                  isBrowserLocalStarter={generatedFiles.some(file => file.path === "localforge-starter.json"
                    && file.content.includes('"browser-localStorage"'))}
                />
              </TabsContent>
            </div>
          </ScrollArea>
        </Tabs>
      </div>
    </div>
  );
}
