import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Canvas as FabricCanvas, Image as FabricImage, IText, Rect } from 'fabric';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { 
  Download, 
  Loader2, 
  RotateCcw, 
  Type, 
  Trash2, 
  Save,
  ZoomIn,
  ZoomOut,
  Move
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
  fontFamily: string;
}

interface ImageTextEditorProps {
  imageUrl: string;
  onClose: () => void;
  onSave: (editedImageUrl: string) => void;
}

const ImageTextEditor: React.FC<ImageTextEditorProps> = ({ imageUrl, onClose, onSave }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [fabricCanvas, setFabricCanvas] = useState<FabricCanvas | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [textRegions, setTextRegions] = useState<TextRegion[]>([]);
  const [originalImage, setOriginalImage] = useState<FabricImage | null>(null);
  const [zoom, setZoom] = useState(1);
  const { toast } = useToast();

  // Initialize canvas
  useEffect(() => {
    if (!canvasRef.current || !containerRef.current) return;

    const container = containerRef.current;
    const canvas = new FabricCanvas(canvasRef.current, {
      width: container.clientWidth,
      height: 500,
      backgroundColor: '#f8f9fa',
      selection: true,
    });

    setFabricCanvas(canvas);

    // Load the image
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const fabricImg = new FabricImage(img, {
        selectable: false,
        evented: false,
      });

      // Scale image to fit canvas
      const scale = Math.min(
        (container.clientWidth - 40) / img.width,
        450 / img.height
      );
      fabricImg.scale(scale);
      fabricImg.set({
        left: (container.clientWidth - img.width * scale) / 2,
        top: (500 - img.height * scale) / 2,
      });

      canvas.add(fabricImg);
      canvas.sendObjectToBack(fabricImg);
      setOriginalImage(fabricImg);
      canvas.renderAll();
    };
    img.src = imageUrl;

    return () => {
      canvas.dispose();
    };
  }, [imageUrl]);

  // Detect text regions using AI
  const detectTextRegions = async () => {
    if (!fabricCanvas || !originalImage) return;

    setIsDetecting(true);
    try {
      // Get image as base64
      const dataUrl = imageUrl;

      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { 
          imageBase64: dataUrl,
          action: 'detect-regions'
        }
      });

      if (error) throw new Error(error.message);
      if (!data.success) throw new Error(data.error);

      const regions: TextRegion[] = data.regions || [];
      setTextRegions(regions);

      // Add text boxes to canvas for each region
      const imgScale = originalImage.scaleX || 1;
      const imgLeft = originalImage.left || 0;
      const imgTop = originalImage.top || 0;

      regions.forEach((region) => {
        // Create a white background rectangle to cover original text
        const bgRect = new Rect({
          left: imgLeft + region.x * imgScale,
          top: imgTop + region.y * imgScale,
          width: region.width * imgScale,
          height: region.height * imgScale,
          fill: '#ffffff',
          selectable: false,
          evented: false,
          opacity: 0.95,
        });
        fabricCanvas.add(bgRect);

        // Create editable text
        const textBox = new IText(region.text, {
          left: imgLeft + region.x * imgScale + 4,
          top: imgTop + region.y * imgScale + 2,
          fontSize: Math.max(12, region.fontSize * imgScale * 0.8),
          fontFamily: 'Noto Sans Devanagari, sans-serif',
          fill: '#000000',
          editable: true,
          selectable: true,
          width: region.width * imgScale - 8,
        });

        // Store region info
        (textBox as any).regionId = region.id;
        (textBox as any).bgRect = bgRect;

        fabricCanvas.add(textBox);
      });

      fabricCanvas.renderAll();
      
      toast({
        title: "Text detected",
        description: `Found ${regions.length} text regions. Click to edit.`,
      });
    } catch (error) {
      console.error('Detection error:', error);
      toast({
        title: "Detection failed",
        description: error instanceof Error ? error.message : "Could not detect text regions",
        variant: "destructive"
      });
    } finally {
      setIsDetecting(false);
    }
  };

  // Add manual text box
  const addTextBox = () => {
    if (!fabricCanvas) return;

    const textBox = new IText('Click to edit', {
      left: 100,
      top: 100,
      fontSize: 24,
      fontFamily: 'Noto Sans Devanagari, sans-serif',
      fill: '#000000',
      editable: true,
      selectable: true,
    });

    fabricCanvas.add(textBox);
    fabricCanvas.setActiveObject(textBox);
    fabricCanvas.renderAll();
  };

  // Delete selected object
  const deleteSelected = () => {
    if (!fabricCanvas) return;
    
    const active = fabricCanvas.getActiveObject();
    if (active) {
      // Also remove associated background rect if exists
      const bgRect = (active as any).bgRect;
      if (bgRect) {
        fabricCanvas.remove(bgRect);
      }
      fabricCanvas.remove(active);
      fabricCanvas.renderAll();
    }
  };

  // Reset canvas
  const resetCanvas = () => {
    if (!fabricCanvas || !originalImage) return;

    // Remove all objects except the original image
    const objects = fabricCanvas.getObjects();
    objects.forEach(obj => {
      if (obj !== originalImage) {
        fabricCanvas.remove(obj);
      }
    });
    
    setTextRegions([]);
    fabricCanvas.renderAll();
    
    toast({
      title: "Canvas reset",
      description: "All edits have been removed",
    });
  };

  // Zoom controls
  const handleZoom = (direction: 'in' | 'out') => {
    if (!fabricCanvas) return;
    
    const newZoom = direction === 'in' ? Math.min(zoom * 1.2, 3) : Math.max(zoom / 1.2, 0.5);
    setZoom(newZoom);
    fabricCanvas.setZoom(newZoom);
    fabricCanvas.renderAll();
  };

  // Save edited image
  const saveImage = useCallback(() => {
    if (!fabricCanvas || !originalImage) return;

    try {
      // Temporarily hide selection
      fabricCanvas.discardActiveObject();
      fabricCanvas.renderAll();

      // Export as data URL
      const dataUrl = fabricCanvas.toDataURL({
        format: 'png',
        quality: 1,
        multiplier: 1 / zoom,
      });

      onSave(dataUrl);
      
      toast({
        title: "Image saved",
        description: "Your edited image is ready",
      });
    } catch (error) {
      toast({
        title: "Save failed",
        description: "Could not save the edited image",
        variant: "destructive"
      });
    }
  }, [fabricCanvas, originalImage, zoom, onSave, toast]);

  // Download image
  const downloadImage = () => {
    if (!fabricCanvas) return;

    fabricCanvas.discardActiveObject();
    fabricCanvas.renderAll();

    const dataUrl = fabricCanvas.toDataURL({
      format: 'png',
      quality: 1,
      multiplier: 1 / zoom,
    });

    const link = document.createElement('a');
    link.download = `edited-marathi-${Date.now()}.png`;
    link.href = dataUrl;
    link.click();

    toast({
      title: "Image downloaded",
      description: "Check your downloads folder",
    });
  };

  return (
    <Card className="card-premium rounded-3xl overflow-hidden border-0">
      <CardContent className="p-6 space-y-4">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              onClick={detectTextRegions}
              disabled={isDetecting}
              className="rounded-xl gap-2 bg-gradient-primary"
            >
              {isDetecting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Type className="w-4 h-4" />
              )}
              {isDetecting ? 'Detecting...' : 'Detect Text'}
            </Button>
            
            <Button
              onClick={addTextBox}
              variant="outline"
              className="rounded-xl gap-2"
            >
              <Type className="w-4 h-4" />
              Add Text
            </Button>

            <Button
              onClick={deleteSelected}
              variant="outline"
              className="rounded-xl gap-2"
            >
              <Trash2 className="w-4 h-4" />
            </Button>

            <Button
              onClick={resetCanvas}
              variant="outline"
              className="rounded-xl gap-2"
            >
              <RotateCcw className="w-4 h-4" />
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Button
              onClick={() => handleZoom('out')}
              variant="outline"
              size="icon"
              className="rounded-xl"
            >
              <ZoomOut className="w-4 h-4" />
            </Button>
            <span className="text-sm text-muted-foreground min-w-12 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <Button
              onClick={() => handleZoom('in')}
              variant="outline"
              size="icon"
              className="rounded-xl"
            >
              <ZoomIn className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Canvas Container */}
        <div 
          ref={containerRef}
          className="relative border border-border rounded-2xl overflow-hidden bg-muted/50"
          style={{ minHeight: '500px' }}
        >
          <canvas ref={canvasRef} />
          
          {isDetecting && (
            <div className="absolute inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center">
              <div className="text-center">
                <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">Detecting text regions with AI...</p>
              </div>
            </div>
          )}
        </div>

        {/* Instructions */}
        <div className="p-4 bg-muted rounded-2xl">
          <h4 className="font-medium text-foreground mb-2">How to edit:</h4>
          <ul className="text-sm text-muted-foreground space-y-1">
            <li>• Click "Detect Text" to find and make text editable</li>
            <li>• Double-click any text box to edit it</li>
            <li>• Drag text boxes to reposition them</li>
            <li>• Use "Add Text" to insert new text anywhere</li>
          </ul>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-3">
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
            Download
          </Button>
          <Button
            onClick={saveImage}
            className="flex-1 h-12 rounded-xl bg-gradient-primary gap-2"
          >
            <Save className="w-4 h-4" />
            Save Changes
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

export default ImageTextEditor;
