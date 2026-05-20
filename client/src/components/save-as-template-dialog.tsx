import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Bookmark, Loader2, Image as ImageIcon, X } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

const CATEGORIES = [
  { value: "dashboard", label: "Dashboard" },
  { value: "ecommerce", label: "E-Commerce" },
  { value: "social", label: "Social" },
  { value: "productivity", label: "Productivity" },
  { value: "landing", label: "Landing Page" },
  { value: "portfolio", label: "Portfolio" },
  { value: "utility", label: "Utility" },
  { value: "game", label: "Game" },
  { value: "other", label: "Other" },
];

interface SaveAsTemplateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  projectName: string;
  existingTemplate?: {
    id: string;
    name: string;
    description: string;
    category: string;
    coverImage?: string | null;
  };
}

export function SaveAsTemplateDialog({
  open,
  onOpenChange,
  projectId,
  projectName,
  existingTemplate,
}: SaveAsTemplateDialogProps) {
  const isEdit = !!existingTemplate;
  const [name, setName] = useState(existingTemplate?.name || projectName);
  const [description, setDescription] = useState(existingTemplate?.description || "");
  const [category, setCategory] = useState(existingTemplate?.category || "other");
  const [coverImage, setCoverImage] = useState<string | null>(existingTemplate?.coverImage || null);
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return;
    setName(existingTemplate?.name || projectName);
    setDescription(existingTemplate?.description || "");
    setCategory(existingTemplate?.category || "other");
    setCoverImage(existingTemplate?.coverImage || null);
  }, [open, projectId, existingTemplate?.id, projectName, existingTemplate?.name, existingTemplate?.description, existingTemplate?.category, existingTemplate?.coverImage]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) {
      toast({ title: "Image too large", description: "Please use an image under 500KB.", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setCoverImage(reader.result as string);
    reader.readAsDataURL(file);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      const body = { name, description, category, coverImage };
      if (isEdit) {
        const res = await apiRequest("PATCH", `/api/project-templates/${existingTemplate!.id}`, body);
        return res.json();
      }
      const res = await apiRequest("POST", `/api/projects/${projectId}/save-as-template`, body);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/project-templates"] });
      import("@/lib/sound").then(m => m.playTick()).catch(() => {});
      toast({
        title: isEdit ? "Template updated" : "Template saved",
        description: isEdit ? `"${name}" has been updated.` : `"${name}" is now in your gallery.`,
      });
      onOpenChange(false);
    },
    onError: () => {
      toast({ title: "Save failed", description: "Could not save template. Try again.", variant: "destructive" });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md rounded-xl" data-testid="dialog-save-template">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2" data-testid="text-save-template-title">
            <Bookmark className="h-5 w-5 text-primary" />
            {isEdit ? "Edit Template" : "Save as Template"}
          </DialogTitle>
          <DialogDescription data-testid="text-save-template-desc">
            {isEdit ? "Update the template metadata." : "Save the current project state as a reusable template."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="template-name">Name</Label>
            <Input
              id="template-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Template name"
              data-testid="input-template-name"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="template-description">Description</Label>
            <Textarea
              id="template-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this template build?"
              rows={3}
              data-testid="input-template-description"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger data-testid="select-template-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORIES.map((c) => (
                  <SelectItem key={c.value} value={c.value} data-testid={`option-category-${c.value}`}>
                    {c.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Cover Image (optional)</Label>
            {coverImage ? (
              <div className="relative rounded-lg overflow-hidden border border-border">
                <img src={coverImage} alt="Cover" className="w-full h-32 object-cover" />
                <Button
                  variant="secondary"
                  size="icon"
                  className="absolute top-1.5 right-1.5 h-7 w-7"
                  onClick={() => setCoverImage(null)}
                  data-testid="button-remove-cover"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-2 h-20 rounded-lg border border-dashed border-border cursor-pointer hover:bg-muted/40 transition-colors" data-testid="button-upload-cover">
                <ImageIcon className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">Upload image (PNG/JPG, ≤500KB)</span>
                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
              </label>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} data-testid="button-save-template-cancel">
            Cancel
          </Button>
          <Button
            onClick={() => saveMut.mutate()}
            disabled={!name.trim() || !description.trim() || saveMut.isPending}
            data-testid="button-save-template-confirm"
          >
            {saveMut.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <Bookmark className="h-4 w-4 mr-1.5" />
            )}
            {isEdit ? "Save Changes" : "Save Template"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
