import React, { useEffect, useRef, useState, useCallback } from 'react';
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
  RefreshCw,
  ZoomIn,
  ZoomOut,
  Type,
  CheckCircle2,
  AlertCircle,
  Check
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';

interface TextRegion {
  id: string;
  text: string;
  originalText: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontStyle: string;
  color: string;
  isEdited: boolean;
}

interface ImageTextEditorProps {
  imageUrl: string;
  onClose: () => void;
  onSave: (editedImageUrl: string) => void;
}

const ImageTextEditor: React.FC<ImageTextEditorProps> = ({ imageUrl, onClose, onSave }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  
  const [isDetecting, setIsDetecting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [textRegions, setTextRegions] = useState<TextRegion[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [editingRegion, setEditingRegion] = useState<TextRegion | null>(null);
  const [editText, setEditText] = useState('');
  const [imageNaturalSize, setImageNaturalSize] = useState({ width: 0, height: 0 });
  const [imageDisplaySize, setImageDisplaySize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [detectionStatus, setDetectionStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  
  const { toast } = useToast();

  // Count edited regions
  const editedCount = textRegions.filter(r => r.isEdited).length;

  // Convert blob URL to base64
  const convertToBase64 = useCallback((url: string): Promise<string> => {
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
          resolve(canvas.toDataURL('image/jpeg', 0.9));
        } else {
          reject(new Error('Could not get canvas context'));
        }
      };
      img.onerror = () => reject(new Error('Could not load image'));
      img.src = url;
    });
  }, []);

  // Handle image load to get dimensions
  const handleImageLoad = useCallback(async () => {
    if (!imageRef.current) return;
    
    const naturalWidth = imageRef.current.naturalWidth;
    const naturalHeight = imageRef.current.naturalHeight;
    const displayWidth = imageRef.current.clientWidth;
    const displayHeight = imageRef.current.clientHeight;
    
    setImageNaturalSize({ width: naturalWidth, height: naturalHeight });
    setImageDisplaySize({ width: displayWidth, height: displayHeight });
    
    try {
      const base64 = await convertToBase64(imageUrl);
      setImageBase64(base64);
    } catch (error) {
      console.error('Failed to convert image:', error);
      toast({ title: "Image load failed", variant: "destructive" });
    }
  }, [imageUrl, convertToBase64, toast]);

  // Detect text regions
  const detectTextRegions = useCallback(async () => {
    if (!imageBase64) {
      toast({ title: "Please wait", description: "Image is still loading..." });
      return;
    }
    
    setIsDetecting(true);
    setDetectionStatus('loading');
    setTextRegions([]);
    setSelectedRegion(null);
    
    try {
      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { imageBase64, action: 'detect-regions' }
      });

      if (error) throw new Error(error.message);
      if (!data.success) throw new Error(data.error || 'Detection failed');

      const regions: TextRegion[] = (data.regions || []).map((r: any) => ({
        ...r,
        originalText: r.text,
        isEdited: false
      }));
      
      setTextRegions(regions);
      setDetectionStatus('success');
      
      if (regions.length > 0) {
        toast({
          title: `${regions.length} text regions found`,
          description: "Tap any highlighted area to edit the text",
        });
      } else {
        setDetectionStatus('error');
        toast({ title: "No text detected", variant: "destructive" });
      }
    } catch (error) {
      console.error('Detection error:', error);
      setDetectionStatus('error');
      toast({
        title: "Detection failed",
        description: error instanceof Error ? error.message : "Could not detect text",
        variant: "destructive"
      });
    } finally {
      setIsDetecting(false);
    }
  }, [imageBase64, toast]);

  // Auto-detect when ready
  useEffect(() => {
    if (imageBase64 && imageNaturalSize.width > 0 && detectionStatus === 'idle') {
      detectTextRegions();
    }
  }, [imageBase64, imageNaturalSize.width, detectionStatus, detectTextRegions]);

  // Calculate scale factor
  const getScaleFactor = useCallback(() => {
    if (!imageNaturalSize.width || !imageDisplaySize.width) return 1;
    return (imageDisplaySize.width / imageNaturalSize.width) * zoom;
  }, [imageNaturalSize.width, imageDisplaySize.width, zoom]);

  // Handle region click - open editor
  const handleRegionClick = (region: TextRegion, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedRegion(region.id);
    setEditingRegion(region);
    setEditText(region.text);
    
    // Focus textarea after state update
    setTimeout(() => textareaRef.current?.focus(), 100);
  };

  // Save edit
  const saveEdit = useCallback(() => {
    if (!editingRegion) return;
    
    const hasChanged = editText !== editingRegion.originalText;
    
    setTextRegions(prev => prev.map(r => 
      r.id === editingRegion.id 
        ? { ...r, text: editText, isEdited: hasChanged } 
        : r
    ));
    
    if (hasChanged) {
      toast({ title: "Text updated", description: "Changes will be applied when you save" });
    }
    
    setEditingRegion(null);
    setSelectedRegion(null);
  }, [editingRegion, editText, toast]);

  // Cancel edit
  const cancelEdit = () => {
    setEditingRegion(null);
    setSelectedRegion(null);
    setEditText('');
  };

  // Copy text
  const copyRegionText = async (region: TextRegion) => {
    await navigator.clipboard.writeText(region.text);
    toast({ title: "Copied!" });
  };

  // Delete region
  const deleteRegion = (regionId: string) => {
    setTextRegions(prev => prev.filter(r => r.id !== regionId));
    setEditingRegion(null);
    setSelectedRegion(null);
    toast({ title: "Region removed" });
  };

  // Zoom controls
  const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 2.5));
  const handleZoomOut = () => setZoom(prev => Math.max(prev - 0.25, 0.5));

  // Generate edited image using canvas fallback for direct text rendering
  const generateEditedImage = async () => {
    if (!imageBase64 || editedCount === 0) {
      toast({ title: "No changes to save", variant: "destructive" });
      return;
    }
    
    setIsGenerating(true);
    try {
      // First try AI-based editing
      const textEdits = textRegions
        .filter(r => r.isEdited)
        .map(r => ({
          originalPosition: { x: r.x, y: r.y },
          originalText: r.originalText,
          newText: r.text,
          style: r.fontStyle,
          fontSize: r.fontSize,
          color: r.color
        }));

      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { imageBase64, action: 'edit-image', textEdits }
      });

      if (error) throw new Error(error.message);
      if (!data.success) throw new Error(data.error);

      onSave(data.imageUrl);
      toast({ title: "Image saved successfully!" });
    } catch (error) {
      console.error('AI edit failed, using canvas fallback:', error);
      
      // Canvas fallback: render text directly on image
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas not supported');
        
        const img = new Image();
        img.crossOrigin = 'anonymous';
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Image load failed'));
          img.src = imageBase64;
        });
        
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);
        
        // Apply each edit
        for (const region of textRegions.filter(r => r.isEdited)) {
          // Clear the original text area
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(region.x, region.y, region.width, region.height);
          
          // Draw new text with proper font
          const fontFamily = region.fontStyle === 'serif' 
            ? '"Noto Serif Devanagari", "Mangal", serif' 
            : '"Noto Sans Devanagari", "Mangal", sans-serif';
          ctx.font = `${region.fontSize}px ${fontFamily}`;
          ctx.fillStyle = region.color || '#000000';
          ctx.textBaseline = 'top';
          
          // Word wrap within the region width
          const words = region.text.split(' ');
          let line = '';
          let lineY = region.y + 2;
          const lineHeight = region.fontSize * 1.2;
          
          for (const word of words) {
            const testLine = line ? `${line} ${word}` : word;
            const metrics = ctx.measureText(testLine);
            if (metrics.width > region.width && line) {
              ctx.fillText(line, region.x, lineY);
              line = word;
              lineY += lineHeight;
            } else {
              line = testLine;
            }
          }
          if (line) {
            ctx.fillText(line, region.x, lineY);
          }
        }
        
        const editedDataUrl = canvas.toDataURL('image/png');
        onSave(editedDataUrl);
        toast({ title: "Image saved (canvas)", description: "Text edits applied directly" });
      } catch (canvasError) {
        console.error('Canvas fallback also failed:', canvasError);
        toast({
          title: "Failed to save",
          description: error instanceof Error ? error.message : "Could not update image",
          variant: "destructive"
        });
      }
    } finally {
      setIsGenerating(false);
    }
  };

  // Download image
  const downloadImage = () => {
    const link = document.createElement('a');
    link.download = `edited-${Date.now()}.png`;
    link.href = imageBase64 || imageUrl;
    link.click();
  };

  const scaleFactor = getScaleFactor();

  return (
    <Card className="card-premium rounded-3xl overflow-hidden border-0 shadow-2xl">
      <CardContent className="p-0">
        {/* Header */}
        <div className="bg-gradient-primary text-white px-4 py-3">
          <div className="flex items-center justify-between">
            <button onClick={onClose} className="p-2 hover:bg-white/20 rounded-xl transition-colors">
              <X className="w-5 h-5" />
            </button>
            
            <div className="text-center">
              <h3 className="font-semibold">Edit Image Text</h3>
              <p className="text-white/70 text-xs">Tap highlighted text to edit</p>
            </div>
            
            <div className="flex items-center gap-1">
              {detectionStatus === 'success' && textRegions.length > 0 && (
                <span className="flex items-center gap-1 px-2 py-1 bg-white/20 rounded-lg text-xs">
                  <CheckCircle2 className="w-3 h-3" />
                  {textRegions.length}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between px-3 py-2 bg-muted/40 border-b border-border">
          <div className="flex items-center gap-1">
            <Button onClick={handleZoomOut} variant="ghost" size="icon" className="h-8 w-8" disabled={zoom <= 0.5}>
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-xs text-muted-foreground w-10 text-center">{Math.round(zoom * 100)}%</span>
            <Button onClick={handleZoomIn} variant="ghost" size="icon" className="h-8 w-8" disabled={zoom >= 2.5}>
              <ZoomIn className="w-4 h-4" />
            </Button>
          </div>
          
          <div className="flex items-center gap-2">
            <Button
              onClick={detectTextRegions}
              disabled={isDetecting || !imageBase64}
              variant="outline"
              size="sm"
              className="h-7 rounded-lg gap-1 text-xs"
            >
              {isDetecting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
              Re-scan
            </Button>
            
            {editedCount > 0 && (
              <span className="px-2 py-0.5 bg-green-500/20 text-green-700 rounded text-xs font-medium">
                {editedCount} edited
              </span>
            )}
          </div>
        </div>

        {/* Image Container */}
        <div 
          ref={containerRef}
          className="relative bg-[#f5f5f5] overflow-auto"
          style={{ maxHeight: '50vh', minHeight: '250px' }}
          onClick={() => { if (!editingRegion) setSelectedRegion(null); }}
        >
          <div 
            className="relative mx-auto p-4"
            style={{ 
              width: 'fit-content',
              transform: `scale(${zoom})`,
              transformOrigin: 'top center'
            }}
          >
            <div className="relative rounded-lg overflow-hidden shadow-lg bg-white">
              <img
                ref={imageRef}
                src={imageUrl}
                alt="Document"
                className="max-w-full h-auto"
                style={{ maxHeight: '400px' }}
                onLoad={handleImageLoad}
                draggable={false}
              />

              {/* Text Region Overlays */}
              {textRegions.map((region) => {
                const displayScale = imageDisplaySize.width / imageNaturalSize.width;
                return (
                  <div
                    key={region.id}
                    className={`absolute border-2 transition-all cursor-pointer ${
                      selectedRegion === region.id 
                        ? 'border-primary bg-primary/20 shadow-lg' 
                        : region.isEdited
                          ? 'border-green-500 bg-green-500/10'
                          : 'border-blue-400/60 bg-blue-400/10 hover:border-blue-500 hover:bg-blue-500/20'
                    }`}
                    style={{
                      left: region.x * displayScale,
                      top: region.y * displayScale,
                      width: Math.max(region.width * displayScale, 40),
                      height: Math.max(region.height * displayScale, 20),
                      borderRadius: 3,
                    }}
                    onClick={(e) => handleRegionClick(region, e)}
                    title={region.text}
                  >
                    {/* Edit indicator */}
                    {region.isEdited && (
                      <div className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-green-500 rounded-full flex items-center justify-center">
                        <Check className="w-2 h-2 text-white" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Loading overlay */}
            {(isDetecting || isGenerating) && (
              <div className="absolute inset-0 bg-white/90 flex items-center justify-center rounded-lg">
                <div className="text-center">
                  <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto mb-3" />
                  <p className="text-sm font-medium">
                    {isDetecting ? 'Scanning for text...' : 'Applying changes...'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Edit Panel - Shows when a region is selected */}
        {editingRegion && (
          <div className="border-t border-border bg-background p-4 animate-in slide-in-from-bottom-2">
            <div className="flex items-start gap-3">
              <div className="flex-1">
                <label className="text-xs font-medium text-muted-foreground mb-1.5 block">
                  Edit text (preserves original style)
                </label>
                <textarea
                  ref={textareaRef}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className="w-full min-h-[80px] p-3 rounded-xl border border-input bg-background text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary"
                  placeholder="Enter new text..."
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && e.metaKey) {
                      e.preventDefault();
                      saveEdit();
                    }
                    if (e.key === 'Escape') {
                      cancelEdit();
                    }
                  }}
                />
                <div className="flex items-center justify-between mt-2">
                  <span className="text-xs text-muted-foreground">
                    Original: "{editingRegion.originalText.substring(0, 50)}{editingRegion.originalText.length > 50 ? '...' : ''}"
                  </span>
                  <div className="flex gap-2">
                    <Button
                      onClick={() => copyRegionText(editingRegion)}
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </Button>
                    <Button
                      onClick={() => deleteRegion(editingRegion.id)}
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 text-destructive hover:text-destructive"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </Button>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="flex gap-2 mt-3">
              <Button onClick={cancelEdit} variant="outline" className="flex-1 h-10 rounded-xl">
                Cancel
              </Button>
              <Button onClick={saveEdit} className="flex-1 h-10 rounded-xl bg-gradient-primary gap-2">
                <Check className="w-4 h-4" />
                Apply Changes
              </Button>
            </div>
          </div>
        )}

        {/* Empty state */}
        {textRegions.length === 0 && !isDetecting && detectionStatus !== 'idle' && (
          <div className="p-8 text-center">
            <Type className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <h4 className="font-medium mb-1">No text detected</h4>
            <p className="text-sm text-muted-foreground mb-4">Upload an image with clearer text</p>
            <Button onClick={detectTextRegions} variant="outline" className="rounded-xl gap-2">
              <RefreshCw className="w-4 h-4" />
              Try Again
            </Button>
          </div>
        )}

        {/* Footer */}
        {!editingRegion && (
          <div className="p-4 bg-muted/30 border-t border-border">
            <div className="flex items-center justify-between mb-3 text-xs text-muted-foreground">
              <span>{textRegions.length} regions detected</span>
              {editedCount > 0 && (
                <span className="text-green-600 font-medium">{editedCount} pending changes</span>
              )}
            </div>
            
            <div className="flex gap-2">
              <Button onClick={onClose} variant="outline" className="flex-1 h-11 rounded-xl">
                Cancel
              </Button>
              <Button onClick={downloadImage} variant="outline" className="h-11 rounded-xl px-4">
                <Download className="w-4 h-4" />
              </Button>
              <Button
                onClick={generateEditedImage}
                disabled={isGenerating || editedCount === 0}
                className="flex-1 h-11 rounded-xl bg-gradient-primary gap-2"
              >
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Save ({editedCount})
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ImageTextEditor;