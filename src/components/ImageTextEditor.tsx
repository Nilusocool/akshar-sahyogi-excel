import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
  AlertCircle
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
  const imageContainerRef = useRef<HTMLDivElement>(null);
  
  const [isDetecting, setIsDetecting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [textRegions, setTextRegions] = useState<TextRegion[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<string | null>(null);
  const [editingRegion, setEditingRegion] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [scale, setScale] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [imageBase64, setImageBase64] = useState<string>('');
  const [detectionStatus, setDetectionStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  
  const { toast } = useToast();

  // Count edited regions
  const editedCount = textRegions.filter(r => r.isEdited).length;
  const totalChars = textRegions.reduce((sum, r) => sum + r.text.length, 0);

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
          const base64 = canvas.toDataURL('image/jpeg', 0.9);
          resolve(base64);
        } else {
          reject(new Error('Could not get canvas context'));
        }
      };
      img.onerror = () => reject(new Error('Could not load image'));
      img.src = url;
    });
  }, []);

  // Load image and get dimensions
  useEffect(() => {
    const img = new Image();
    img.onload = async () => {
      const containerWidth = containerRef.current?.clientWidth || 600;
      const maxHeight = 450;
      const imgScale = Math.min(containerWidth / img.width, maxHeight / img.height, 1);
      setScale(imgScale);
      setImageSize({ width: img.width, height: img.height });
      
      try {
        const base64 = await convertToBase64(imageUrl);
        setImageBase64(base64);
      } catch (error) {
        console.error('Failed to convert image to base64:', error);
        toast({
          title: "Image load failed",
          description: "Could not process the image",
          variant: "destructive"
        });
      }
    };
    img.src = imageUrl;
  }, [imageUrl, convertToBase64, toast]);

  // Detect text regions
  const detectTextRegions = useCallback(async () => {
    if (!imageBase64) {
      toast({
        title: "Please wait",
        description: "Image is still loading...",
      });
      return;
    }
    
    setIsDetecting(true);
    setDetectionStatus('loading');
    setTextRegions([]);
    
    try {
      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { 
          imageBase64: imageBase64,
          action: 'detect-regions'
        }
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
          title: "Text detected!",
          description: `Found ${regions.length} text regions. Tap any region to edit.`,
        });
      } else {
        toast({
          title: "No text found",
          description: "Try uploading a clearer image with visible text",
          variant: "destructive"
        });
        setDetectionStatus('error');
      }
    } catch (error) {
      console.error('Detection error:', error);
      setDetectionStatus('error');
      toast({
        title: "Detection failed",
        description: error instanceof Error ? error.message : "Could not detect text regions",
        variant: "destructive"
      });
    } finally {
      setIsDetecting(false);
    }
  }, [imageBase64, toast]);

  // Auto-detect when base64 is ready
  useEffect(() => {
    if (imageBase64 && imageSize.width > 0 && detectionStatus === 'idle') {
      detectTextRegions();
    }
  }, [imageBase64, imageSize.width, detectionStatus, detectTextRegions]);

  // Handle region click
  const handleRegionClick = (region: TextRegion, e: React.MouseEvent) => {
    e.stopPropagation();
    if (editingRegion) return;
    
    setSelectedRegion(region.id);
    
    // Position context menu
    const rect = (e.target as HTMLElement).getBoundingClientRect();
    setContextMenuPos({ 
      x: rect.left + rect.width / 2, 
      y: rect.bottom + 8
    });
  };

  // Close context menu
  const closeContextMenu = useCallback(() => {
    setContextMenuPos(null);
  }, []);

  // Handle click outside
  const handleContainerClick = useCallback(() => {
    if (editingRegion) return;
    closeContextMenu();
    setSelectedRegion(null);
  }, [editingRegion, closeContextMenu]);

  // Start editing
  const startEditing = useCallback(() => {
    const region = textRegions.find(r => r.id === selectedRegion);
    if (region) {
      setEditText(region.text);
      setEditingRegion(region.id);
    }
    closeContextMenu();
  }, [textRegions, selectedRegion, closeContextMenu]);

  // Save edit
  const saveEdit = useCallback(() => {
    if (editingRegion) {
      setTextRegions(prev => prev.map(r => 
        r.id === editingRegion 
          ? { ...r, text: editText, isEdited: editText !== r.originalText } 
          : r
      ));
    }
    setEditingRegion(null);
    setSelectedRegion(null);
  }, [editingRegion, editText]);

  // Copy text
  const copyText = useCallback(async () => {
    const region = textRegions.find(r => r.id === selectedRegion);
    if (region) {
      await navigator.clipboard.writeText(region.text);
      toast({ title: "Copied!", description: "Text copied to clipboard" });
    }
    closeContextMenu();
  }, [textRegions, selectedRegion, toast, closeContextMenu]);

  // Delete region
  const deleteRegion = useCallback(() => {
    setTextRegions(prev => prev.filter(r => r.id !== selectedRegion));
    setSelectedRegion(null);
    closeContextMenu();
  }, [selectedRegion, closeContextMenu]);

  // Zoom controls
  const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 3));
  const handleZoomOut = () => setZoom(prev => Math.max(prev - 0.25, 0.5));

  // Generate edited image
  const generateEditedImage = async () => {
    if (!imageBase64) {
      toast({
        title: "Please wait",
        description: "Image is still loading...",
      });
      return;
    }

    if (editedCount === 0) {
      toast({
        title: "No changes made",
        description: "Edit some text regions first",
        variant: "destructive"
      });
      return;
    }
    
    setIsGenerating(true);
    try {
      const textEdits = textRegions
        .filter(r => r.isEdited)
        .map(r => ({
          originalPosition: { x: r.x, y: r.y },
          text: r.text,
          style: r.fontStyle,
          fontSize: r.fontSize,
          color: r.color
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
        title: "Image updated!",
        description: `${editedCount} text region${editedCount > 1 ? 's' : ''} updated successfully`,
      });
    } catch (error) {
      console.error('Generation error:', error);
      toast({
        title: "Failed to save",
        description: error instanceof Error ? error.message : "Could not update image",
        variant: "destructive"
      });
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
    toast({ title: "Downloaded", description: "Check your downloads folder" });
  };

  return (
    <Card className="card-premium rounded-3xl overflow-hidden border-0 shadow-2xl">
      <CardContent className="p-0">
        {/* Header */}
        <div className="bg-gradient-primary text-white px-5 py-4">
          <div className="flex items-center justify-between">
            <button 
              onClick={onClose} 
              className="p-2 hover:bg-white/20 rounded-xl transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
            
            <div className="text-center">
              <h3 className="font-semibold text-lg">Edit Image Text</h3>
              <p className="text-white/80 text-xs">Tap detected text to edit</p>
            </div>
            
            <div className="flex items-center gap-1.5">
              {detectionStatus === 'success' && (
                <span className="flex items-center gap-1 px-2 py-1 bg-white/20 rounded-lg text-xs">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {textRegions.length}
                </span>
              )}
              {detectionStatus === 'error' && (
                <span className="flex items-center gap-1 px-2 py-1 bg-red-500/30 rounded-lg text-xs">
                  <AlertCircle className="w-3.5 h-3.5" />
                  Error
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Toolbar */}
        <div className="flex items-center justify-between px-4 py-3 bg-muted/50 border-b border-border">
          <div className="flex items-center gap-2">
            <Button
              onClick={handleZoomOut}
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg"
              disabled={zoom <= 0.5}
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-xs text-muted-foreground min-w-[3rem] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <Button
              onClick={handleZoomIn}
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg"
              disabled={zoom >= 3}
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
          </div>
          
          <div className="flex items-center gap-2">
            <Button
              onClick={detectTextRegions}
              disabled={isDetecting || !imageBase64}
              variant="outline"
              size="sm"
              className="h-8 rounded-lg gap-1.5 text-xs"
            >
              {isDetecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              Re-detect
            </Button>
            
            {editedCount > 0 && (
              <span className="px-2 py-1 bg-primary/10 text-primary rounded-lg text-xs font-medium">
                {editedCount} edited
              </span>
            )}
          </div>
        </div>

        {/* Image Container */}
        <div 
          ref={containerRef}
          className="relative bg-gradient-to-b from-muted/30 to-muted/60 overflow-auto"
          style={{ maxHeight: '55vh', minHeight: '300px' }}
          onClick={handleContainerClick}
        >
          <div 
            ref={imageContainerRef}
            className="relative mx-auto transition-transform duration-200"
            style={{ 
              width: imageSize.width * scale * zoom,
              height: imageSize.height * scale * zoom,
              margin: '16px auto'
            }}
          >
            {/* Image with shadow */}
            <div className="relative rounded-xl overflow-hidden shadow-xl">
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
                  className={`absolute transition-all duration-200 ${
                    editingRegion === region.id 
                      ? 'z-20' 
                      : selectedRegion === region.id 
                        ? 'z-10 ring-2 ring-primary shadow-lg' 
                        : 'hover:ring-2 hover:ring-primary/50 cursor-pointer'
                  } ${region.isEdited ? 'bg-green-500/20' : ''}`}
                  style={{
                    left: region.x * scale * zoom,
                    top: region.y * scale * zoom,
                    width: region.width * scale * zoom,
                    height: region.height * scale * zoom,
                    minHeight: 16 * zoom,
                    borderRadius: 4,
                  }}
                  onClick={(e) => handleRegionClick(region, e)}
                >
                  {/* Edit indicator */}
                  {region.isEdited && !editingRegion && (
                    <div className="absolute -top-2 -right-2 w-4 h-4 bg-green-500 rounded-full flex items-center justify-center">
                      <Pencil className="w-2.5 h-2.5 text-white" />
                    </div>
                  )}

                  {/* Inline editor */}
                  {editingRegion === region.id && (
                    <div 
                      className="absolute inset-0 bg-white rounded shadow-2xl border-2 border-primary"
                      style={{ 
                        margin: -2,
                        padding: 4,
                        width: 'calc(100% + 4px)',
                        height: 'auto',
                        minHeight: 'calc(100% + 4px)'
                      }}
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
                        className="w-full h-full border-none outline-none resize-none bg-transparent text-black"
                        style={{
                          fontSize: Math.max(12, region.fontSize * scale * zoom * 0.9),
                          fontFamily: region.fontStyle === 'serif' ? 'Georgia, serif' : 'system-ui, sans-serif',
                          lineHeight: 1.3,
                          minHeight: 32,
                        }}
                        placeholder="Enter text..."
                      />
                      <div className="flex gap-1 mt-1">
                        <button 
                          onClick={saveEdit}
                          className="px-2 py-0.5 bg-primary text-white text-xs rounded"
                        >
                          Save
                        </button>
                        <button 
                          onClick={() => {
                            setEditingRegion(null);
                            setSelectedRegion(null);
                          }}
                          className="px-2 py-0.5 bg-muted text-muted-foreground text-xs rounded"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Loading overlay */}
            {(isDetecting || isGenerating) && (
              <div className="absolute inset-0 bg-background/90 backdrop-blur-sm flex items-center justify-center rounded-xl">
                <div className="text-center p-6">
                  <div className="relative mb-4">
                    <div className="w-16 h-16 rounded-full bg-primary/20 flex items-center justify-center mx-auto">
                      <Loader2 className="w-8 h-8 animate-spin text-primary" />
                    </div>
                  </div>
                  <p className="text-sm font-medium text-foreground mb-1">
                    {isDetecting ? 'Detecting text regions...' : 'Generating edited image...'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {isDetecting ? 'Analyzing document with AI' : 'Applying your changes'}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Context Menu */}
        {contextMenuPos && selectedRegion && !editingRegion && (
          <div
            className="fixed z-50 bg-card border border-border rounded-xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            style={{
              left: Math.min(contextMenuPos.x - 70, window.innerWidth - 160),
              top: Math.min(contextMenuPos.y, window.innerHeight - 180),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={startEditing}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-primary hover:text-white transition-colors text-left"
            >
              <Pencil className="w-4 h-4" />
              <span className="text-sm font-medium">Edit Text</span>
            </button>
            <button
              onClick={copyText}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-muted transition-colors text-left"
            >
              <Copy className="w-4 h-4" />
              <span className="text-sm font-medium">Copy</span>
            </button>
            <button
              onClick={deleteRegion}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-destructive hover:text-destructive-foreground transition-colors text-left"
            >
              <Trash2 className="w-4 h-4" />
              <span className="text-sm font-medium">Remove</span>
            </button>
          </div>
        )}

        {/* Empty state */}
        {textRegions.length === 0 && !isDetecting && detectionStatus !== 'idle' && (
          <div className="p-8 text-center">
            <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-4">
              <Type className="w-8 h-8 text-muted-foreground" />
            </div>
            <h4 className="font-semibold text-foreground mb-2">No text detected</h4>
            <p className="text-sm text-muted-foreground mb-4">
              Make sure the image has clear, readable text
            </p>
            <Button onClick={detectTextRegions} className="rounded-xl gap-2" variant="outline">
              <RefreshCw className="w-4 h-4" />
              Try Again
            </Button>
          </div>
        )}

        {/* Footer */}
        <div className="p-4 bg-muted/30 border-t border-border">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs text-muted-foreground">
              {textRegions.length} regions • {totalChars} characters
            </span>
            {editedCount > 0 && (
              <span className="text-xs text-green-600 font-medium">
                {editedCount} change{editedCount > 1 ? 's' : ''} pending
              </span>
            )}
          </div>
          
          <div className="flex gap-3">
            <Button
              onClick={onClose}
              variant="outline"
              className="flex-1 h-11 rounded-xl"
            >
              Cancel
            </Button>
            <Button
              onClick={downloadImage}
              variant="outline"
              className="h-11 rounded-xl"
            >
              <Download className="w-4 h-4" />
            </Button>
            <Button
              onClick={generateEditedImage}
              disabled={isGenerating || editedCount === 0}
              className="flex-1 h-11 rounded-xl bg-gradient-primary gap-2"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Save Changes
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default ImageTextEditor;