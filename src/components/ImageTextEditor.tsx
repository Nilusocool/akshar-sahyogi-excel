import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { 
  Download, 
  Loader2, 
  Save,
  X,
  Pencil,
  Copy,
  Trash2,
  MousePointer2,
  RefreshCw
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

interface TextRegion {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontStyle: string;
  color: string;
}

interface ImageTextEditorProps {
  imageUrl: string;
  onClose: () => void;
  onSave: (editedImageUrl: string) => void;
}

const ImageTextEditor: React.FC<ImageTextEditorProps> = ({ imageUrl, onClose, onSave }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [textRegions, setTextRegions] = useState<TextRegion[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [editingRegion, setEditingRegion] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [scale, setScale] = useState(1);
  const [characterCount, setCharacterCount] = useState(0);
  const [imageBase64, setImageBase64] = useState<string>('');
  const { toast } = useToast();

  // Convert blob URL to base64
  const convertToBase64 = (url: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0);
          const base64 = canvas.toDataURL('image/jpeg', 0.9);
          resolve(base64);
        } else {
          reject(new Error('Could not get canvas context'));
        }
      };
      img.onerror = () => reject(new Error('Could not load image'));
      img.src = url;
    });
  };

  // Load image and get dimensions
  useEffect(() => {
    const img = new Image();
    img.onload = async () => {
      const containerWidth = containerRef.current?.clientWidth || 400;
      const maxHeight = 500;
      const imgScale = Math.min(containerWidth / img.width, maxHeight / img.height, 1);
      setScale(imgScale);
      setImageSize({ width: img.width, height: img.height });
      
      // Convert to base64 for API calls
      try {
        const base64 = await convertToBase64(imageUrl);
        setImageBase64(base64);
      } catch (error) {
        console.error('Failed to convert image to base64:', error);
      }
    };
    img.src = imageUrl;
  }, [imageUrl]);

  // Detect text regions
  const detectTextRegions = async () => {
    if (!imageBase64) {
      toast({
        title: "Please wait",
        description: "Image is still loading...",
        variant: "destructive"
      });
      return;
    }
    
    setIsDetecting(true);
    try {
      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { 
          imageBase64: imageBase64,
          action: 'detect-regions'
        }
      });

      if (error) throw new Error(error.message);
      if (!data.success) throw new Error(data.error);

      const regions: TextRegion[] = data.regions || [];
      setTextRegions(regions);
      
      // Calculate total characters
      const totalChars = regions.reduce((sum, r) => sum + r.text.length, 0);
      setCharacterCount(totalChars);
      
      toast({
        title: "Text detected",
        description: `Found ${regions.length} text regions. Tap to edit.`,
      });
    } catch (error) {
      console.error('Detection error:', error);
      toast({
        title: "Detection failed",
        description: error instanceof Error ? error.message : "Could not detect text",
        variant: "destructive"
      });
    } finally {
      setIsDetecting(false);
    }
  };

  // Auto-detect when base64 is ready
  useEffect(() => {
    if (imageBase64 && imageSize.width > 0) {
      detectTextRegions();
    }
  }, [imageBase64, imageSize.width]);

  // Handle region click
  const handleRegionClick = (region: TextRegion, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedRegion(region.id);
    setContextMenuPos({ x: e.clientX, y: e.clientY });
  };

  // Close context menu
  const closeContextMenu = () => {
    setContextMenuPos(null);
  };

  // Start editing
  const startEditing = () => {
    const region = textRegions.find(r => r.id === selectedRegion);
    if (region) {
      setEditText(region.text);
      setEditingRegion(region.id);
    }
    closeContextMenu();
  };

  // Save edit
  const saveEdit = () => {
    if (editingRegion) {
      setTextRegions(prev => prev.map(r => 
        r.id === editingRegion ? { ...r, text: editText } : r
      ));
      
      // Update character count
      const totalChars = textRegions.reduce((sum, r) => 
        r.id === editingRegion ? sum + editText.length : sum + r.text.length, 0
      );
      setCharacterCount(totalChars);
    }
    setEditingRegion(null);
    setSelectedRegion(null);
  };

  // Copy text
  const copyText = async () => {
    const region = textRegions.find(r => r.id === selectedRegion);
    if (region) {
      await navigator.clipboard.writeText(region.text);
      toast({ title: "Copied!", description: "Text copied to clipboard" });
    }
    closeContextMenu();
  };

  // Delete region
  const deleteRegion = () => {
    setTextRegions(prev => prev.filter(r => r.id !== selectedRegion));
    setSelectedRegion(null);
    closeContextMenu();
  };

  // Generate edited image using AI
  const generateEditedImage = async () => {
    if (!imageBase64) {
      toast({
        title: "Please wait",
        description: "Image is still loading...",
        variant: "destructive"
      });
      return;
    }
    
    setIsGenerating(true);
    try {
      // Create a description of all text changes
      const textEdits = textRegions.map(r => ({
        originalPosition: { x: r.x, y: r.y },
        text: r.text,
        style: r.fontStyle,
        fontSize: r.fontSize
      }));

      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { 
          imageBase64: imageBase64,
          action: 'edit-image',
          textEdits: textEdits
        }
      });

      if (error) throw new Error(error.message);
      if (!data.success) throw new Error(data.error);

      onSave(data.imageUrl);
      
      toast({
        title: "Image saved",
        description: "Text has been updated on the image",
      });
    } catch (error) {
      console.error('Generation error:', error);
      toast({
        title: "Failed to generate",
        description: error instanceof Error ? error.message : "Could not update image",
        variant: "destructive"
      });
    } finally {
      setIsGenerating(false);
    }
  };

  // Download current view
  const downloadImage = () => {
    const link = document.createElement('a');
    link.download = `edited-${Date.now()}.png`;
    link.href = imageUrl;
    link.click();
    toast({ title: "Downloaded", description: "Check your downloads folder" });
  };

  return (
    <Card className="card-premium rounded-3xl overflow-hidden border-0">
      <CardContent className="p-0">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b border-border bg-muted/30">
          <button onClick={onClose} className="p-2 hover:bg-muted rounded-xl transition-colors">
            <X className="w-5 h-5 text-foreground" />
          </button>
          <span className="text-sm text-primary font-medium">Tap text or image to edit.</span>
          <span className="text-sm text-muted-foreground">{characterCount} characters</span>
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-end gap-2 p-3 border-b border-border">
          <Button
            onClick={detectTextRegions}
            disabled={isDetecting}
            variant="outline"
            size="sm"
            className="rounded-xl gap-2"
          >
            {isDetecting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            Re-detect
          </Button>
          <Button
            onClick={generateEditedImage}
            disabled={isGenerating}
            className="rounded-xl gap-2 bg-gradient-primary"
            size="sm"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save
          </Button>
        </div>

        {/* Image Container */}
        <div 
          ref={containerRef}
          className="relative bg-muted/80 overflow-auto"
          style={{ maxHeight: '60vh' }}
          onClick={() => {
            closeContextMenu();
            if (!editingRegion) setSelectedRegion(null);
          }}
        >
          {/* Image */}
          <div 
            className="relative mx-auto"
            style={{ 
              width: imageSize.width * scale,
              height: imageSize.height * scale
            }}
          >
            <img
              src={imageUrl}
              alt="Document"
              className="w-full h-full object-contain"
              draggable={false}
            />

            {/* Text Region Overlays */}
            {textRegions.map((region) => (
              <div
                key={region.id}
                className={`absolute cursor-pointer transition-all duration-200 ${
                  selectedRegion === region.id 
                    ? 'ring-2 ring-primary ring-offset-2 bg-primary/10' 
                    : 'hover:bg-primary/5'
                }`}
                style={{
                  left: region.x * scale,
                  top: region.y * scale,
                  width: region.width * scale,
                  height: region.height * scale,
                  minHeight: 20,
                }}
                onClick={(e) => handleRegionClick(region, e)}
              >
                {/* Selection handles */}
                {selectedRegion === region.id && (
                  <>
                    <div className="absolute -top-1.5 -left-1.5 w-3 h-3 bg-primary rounded-full" />
                    <div className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-primary rounded-full" />
                    <div className="absolute -bottom-1.5 -left-1.5 w-3 h-3 bg-primary rounded-full" />
                    <div className="absolute -bottom-1.5 -right-1.5 w-3 h-3 bg-primary rounded-full" />
                  </>
                )}

                {/* Inline editor */}
                {editingRegion === region.id && (
                  <div 
                    className="absolute inset-0 bg-white z-10"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <textarea
                      value={editText}
                      onChange={(e) => setEditText(e.target.value)}
                      onBlur={saveEdit}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          saveEdit();
                        }
                        if (e.key === 'Escape') {
                          setEditingRegion(null);
                          setSelectedRegion(null);
                        }
                      }}
                      autoFocus
                      className="w-full h-full p-1 border-none outline-none resize-none bg-white text-black"
                      style={{
                        fontSize: Math.max(12, region.fontSize * scale * 0.8),
                        fontFamily: region.fontStyle === 'serif' ? 'serif' : 'sans-serif',
                        lineHeight: 1.2,
                      }}
                    />
                  </div>
                )}
              </div>
            ))}

            {/* Loading overlay */}
            {(isDetecting || isGenerating) && (
              <div className="absolute inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center">
                <div className="text-center">
                  <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">
                    {isDetecting ? 'Detecting text...' : 'Generating image...'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Context Menu */}
        {contextMenuPos && selectedRegion && (
          <div
            className="fixed z-50 bg-card border border-border rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
            style={{
              left: Math.min(contextMenuPos.x, window.innerWidth - 160),
              top: Math.min(contextMenuPos.y, window.innerHeight - 200),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={startEditing}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted transition-colors text-left"
            >
              <Pencil className="w-5 h-5 text-muted-foreground" />
              <span className="font-medium">Edit</span>
            </button>
            <button
              onClick={copyText}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted transition-colors text-left"
            >
              <Copy className="w-5 h-5 text-muted-foreground" />
              <span className="font-medium">Copy</span>
            </button>
            <button
              onClick={deleteRegion}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted transition-colors text-left"
            >
              <Trash2 className="w-5 h-5 text-muted-foreground" />
              <span className="font-medium">Delete</span>
            </button>
            <button
              onClick={() => {
                setTextRegions(prev => prev.map(r => ({ ...r })));
                setSelectedRegion(null);
                closeContextMenu();
              }}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-muted transition-colors text-left"
            >
              <MousePointer2 className="w-5 h-5 text-muted-foreground" />
              <span className="font-medium">Select All</span>
            </button>
          </div>
        )}

        {/* Footer with instructions */}
        {textRegions.length === 0 && !isDetecting && (
          <div className="p-6 text-center">
            <p className="text-muted-foreground mb-4">No text detected yet</p>
            <Button onClick={detectTextRegions} className="rounded-xl gap-2">
              <MousePointer2 className="w-4 h-4" />
              Detect Text Regions
            </Button>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex gap-3 p-4 border-t border-border">
          <Button
            onClick={onClose}
            variant="outline"
            className="flex-1 h-12 rounded-xl"
          >
            Cancel
          </Button>
          <Button
            onClick={downloadImage}
            variant="outline"
            className="h-12 rounded-xl gap-2"
          >
            <Download className="w-4 h-4" />
          </Button>
          <Button
            onClick={generateEditedImage}
            disabled={isGenerating}
            className="flex-1 h-12 rounded-xl bg-gradient-primary gap-2"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Changes
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default ImageTextEditor;
