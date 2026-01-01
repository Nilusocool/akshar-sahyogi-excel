import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { 
  Upload, 
  FileText, 
  Download, 
  Loader2, 
  Eye, 
  Languages, 
  Copy, 
  BookOpen, 
  ChevronDown, 
  Sparkles,
  Check,
  ImageIcon,
  Wand2,
  FileSpreadsheet,
  FileDown
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { jsPDF } from 'jspdf';
import { supabase } from '@/integrations/supabase/client';

interface OCRStep {
  id: number;
  title: string;
  icon: React.ReactNode;
  completed: boolean;
  active: boolean;
}

interface TranslationResult {
  translation: string;
  wordMeanings: { word: string; meaning: string }[];
}

const MarathiOCR = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [translationResult, setTranslationResult] = useState<TranslationResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [showTranslation, setShowTranslation] = useState(false);
  const { toast } = useToast();

  const [steps, setSteps] = useState<OCRStep[]>([
    { id: 1, title: 'Upload', icon: <Upload className="w-5 h-5" />, completed: false, active: true },
    { id: 2, title: 'Extract', icon: <Wand2 className="w-5 h-5" />, completed: false, active: false },
    { id: 3, title: 'Review', icon: <Eye className="w-5 h-5" />, completed: false, active: false },
    { id: 4, title: 'Export', icon: <Download className="w-5 h-5" />, completed: false, active: false },
  ]);

  const updateStepStatus = (stepId: number, completed: boolean, active: boolean = false) => {
    setSteps(prev => prev.map(step => 
      step.id === stepId 
        ? { ...step, completed, active }
        : step.id === stepId + 1 && completed
        ? { ...step, active: true }
        : { ...step, active: false }
    ));
  };

  const copyToClipboard = async () => {
    if (!extractedText.trim()) {
      toast({
        title: "Nothing to copy",
        description: "No text available to copy",
        variant: "destructive"
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(extractedText);
      toast({
        title: "Copied!",
        description: "Marathi text copied to clipboard",
      });
    } catch (error) {
      const textArea = document.createElement('textarea');
      textArea.value = extractedText;
      textArea.style.position = 'fixed';
      textArea.style.left = '-999999px';
      textArea.style.top = '-999999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      
      try {
        document.execCommand('copy');
        toast({
          title: "Copied!",
          description: "Marathi text copied to clipboard",
        });
      } catch (err) {
        toast({
          title: "Copy failed",
          description: "Please select and copy the text manually",
          variant: "destructive"
        });
      }
      
      document.body.removeChild(textArea);
    }
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        toast({
          title: "Invalid file type",
          description: "Please select an image file (PNG, JPG, JPEG)",
          variant: "destructive"
        });
        return;
      }

      setSelectedFile(file);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
      updateStepStatus(1, true);
      setExtractedText('');
      setTranslationResult(null);
      setShowTranslation(false);
      
      toast({
        title: "Image uploaded",
        description: file.name,
      });
    }
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = error => reject(error);
    });
  };

  const performOCR = async () => {
    if (!selectedFile) return;

    setIsProcessing(true);
    setTranslationResult(null);
    setShowTranslation(false);
    updateStepStatus(2, false, true);

    try {
      const base64Image = await fileToBase64(selectedFile);
      
      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { 
          imageBase64: base64Image,
          action: 'ocr'
        }
      });

      if (error) {
        throw new Error(error.message || 'OCR processing failed');
      }

      if (!data.success) {
        throw new Error(data.error || 'Failed to extract text');
      }

      setExtractedText(data.result);
      updateStepStatus(2, true);
      updateStepStatus(3, false, true);
      
      toast({
        title: "Text extracted",
        description: `${data.result.length} characters detected`,
      });
    } catch (error) {
      let errorMessage = "Failed to extract text from image.";
      if (error instanceof Error) {
        if (error.message.includes('Rate limit')) {
          errorMessage = "Rate limit exceeded. Please wait and try again.";
        } else if (error.message.includes('credits')) {
          errorMessage = "AI credits exhausted.";
        } else {
          errorMessage = error.message;
        }
      }
      
      toast({
        title: "OCR failed",
        description: errorMessage,
        variant: "destructive"
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const translateText = async () => {
    if (!extractedText.trim()) {
      toast({
        title: "No text to translate",
        description: "Please extract Marathi text first",
        variant: "destructive"
      });
      return;
    }

    setIsTranslating(true);

    try {
      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { 
          text: extractedText,
          action: 'translate'
        }
      });

      if (error) {
        throw new Error(error.message || 'Translation failed');
      }

      if (!data.success) {
        throw new Error(data.error || 'Failed to translate text');
      }

      try {
        const parsed = JSON.parse(data.result);
        setTranslationResult({
          translation: parsed.translation || data.result,
          wordMeanings: parsed.wordMeanings || []
        });
      } catch {
        setTranslationResult({
          translation: data.result,
          wordMeanings: []
        });
      }
      
      setShowTranslation(true);
      
      toast({
        title: "Translation complete",
        description: "Marathi text translated with word meanings",
      });
    } catch (error) {
      let errorMessage = "Failed to translate text.";
      if (error instanceof Error) {
        if (error.message.includes('Rate limit')) {
          errorMessage = "Rate limit exceeded. Please wait.";
        } else if (error.message.includes('credits')) {
          errorMessage = "AI credits exhausted.";
        } else {
          errorMessage = error.message;
        }
      }
      
      toast({
        title: "Translation failed",
        description: errorMessage,
        variant: "destructive"
      });
    } finally {
      setIsTranslating(false);
    }
  };

  const handleTextChange = (value: string) => {
    setExtractedText(value);
    setTranslationResult(null);
    setShowTranslation(false);
    if (value.trim()) {
      updateStepStatus(3, true);
      updateStepStatus(4, false, true);
    }
  };

  // Parse extracted text into structured rows (split by lines)
  const parseTextToRows = (text: string): string[] => {
    return text.split('\n').filter(line => line.trim() !== '');
  };

  const exportToExcel = () => {
    if (!extractedText.trim()) {
      toast({
        title: "No text to export",
        description: "Please extract or enter some text first",
        variant: "destructive"
      });
      return;
    }

    try {
      // Create workbook
      const wb = XLSX.utils.book_new();
      
      // Parse text into rows
      const textRows = parseTextToRows(extractedText);
      
      // Create main data sheet with proper structure
      const mainData: (string | number)[][] = [];
      
      // Title row
      mainData.push(['MARATHI OCR EXPORT']);
      mainData.push([`Generated: ${new Date().toLocaleString()}`]);
      mainData.push([]);
      
      // Marathi text section header
      mainData.push(['S.No.', 'Extracted Marathi Text', '', '']);
      
      // Add each line of Marathi text
      textRows.forEach((line, index) => {
        mainData.push([index + 1, line, '', '']);
      });
      
      // Add translation section if available
      if (translationResult?.translation) {
        mainData.push([]);
        mainData.push(['S.No.', 'English Translation', '', '']);
        
        const translationRows = parseTextToRows(translationResult.translation);
        translationRows.forEach((line, index) => {
          mainData.push([index + 1, line, '', '']);
        });
        
        // Add word meanings section
        if (translationResult.wordMeanings && translationResult.wordMeanings.length > 0) {
          mainData.push([]);
          mainData.push(['S.No.', 'Marathi Word', 'English Meaning', '']);
          
          translationResult.wordMeanings.forEach((item, index) => {
            mainData.push([index + 1, item.word, item.meaning, '']);
          });
        }
      }
      
      // Create worksheet from array
      const ws = XLSX.utils.aoa_to_sheet(mainData);
      
      // Set column widths
      ws['!cols'] = [
        { wch: 8 },   // S.No.
        { wch: 50 },  // Main text
        { wch: 40 },  // Translation/Meaning
        { wch: 10 }   // Buffer
      ];
      
      // Merge title cell
      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }, // Merge title
        { s: { r: 1, c: 0 }, e: { r: 1, c: 2 } }  // Merge date
      ];
      
      // Add to workbook
      XLSX.utils.book_append_sheet(wb, ws, 'OCR Data');
      
      // Write and save
      const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
      const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      
      const fileName = `marathi-ocr-${new Date().toISOString().split('T')[0]}.xlsx`;
      saveAs(blob, fileName);
      
      updateStepStatus(4, true);
      
      toast({
        title: "Excel exported",
        description: fileName,
      });
    } catch (error) {
      console.error('Excel export error:', error);
      toast({
        title: "Export failed",
        description: "Could not create Excel file",
        variant: "destructive"
      });
    }
  };

  const exportToPDF = () => {
    if (!extractedText.trim()) {
      toast({
        title: "No text to export",
        description: "Please extract or enter some text first",
        variant: "destructive"
      });
      return;
    }

    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 15;
      const contentWidth = pageWidth - margin * 2;
      let y = margin;

      const checkPageBreak = (requiredHeight: number) => {
        if (y + requiredHeight > pageHeight - margin) {
          pdf.addPage();
          y = margin;
          return true;
        }
        return false;
      };

      // Header
      pdf.setFillColor(79, 70, 229); // Primary color
      pdf.rect(0, 0, pageWidth, 40, 'F');
      
      pdf.setTextColor(255, 255, 255);
      pdf.setFontSize(20);
      pdf.setFont('helvetica', 'bold');
      pdf.text('MARATHI OCR REPORT', pageWidth / 2, 18, { align: 'center' });
      
      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Generated: ${new Date().toLocaleString()}`, pageWidth / 2, 30, { align: 'center' });
      
      y = 50;
      pdf.setTextColor(0, 0, 0);

      // Table drawing helper
      const drawTable = (headers: string[], rows: string[][], startY: number): number => {
        const colWidths = headers.length === 2 
          ? [15, contentWidth - 15] 
          : [15, (contentWidth - 15) / 2, (contentWidth - 15) / 2];
        const rowHeight = 8;
        const cellPadding = 2;
        let currentY = startY;

        // Draw header
        checkPageBreak(rowHeight + 5);
        pdf.setFillColor(243, 244, 246);
        pdf.rect(margin, currentY, contentWidth, rowHeight, 'F');
        pdf.setDrawColor(209, 213, 219);
        pdf.rect(margin, currentY, contentWidth, rowHeight, 'S');

        pdf.setFontSize(9);
        pdf.setFont('helvetica', 'bold');
        let xOffset = margin;
        headers.forEach((header, i) => {
          pdf.text(header, xOffset + cellPadding, currentY + 5.5);
          if (i < headers.length - 1) {
            pdf.line(xOffset + colWidths[i], currentY, xOffset + colWidths[i], currentY + rowHeight);
          }
          xOffset += colWidths[i];
        });
        currentY += rowHeight;

        // Draw rows
        pdf.setFont('helvetica', 'normal');
        rows.forEach((row) => {
          // Calculate row height based on content
          const maxLines = Math.max(...row.map((cell, i) => {
            const cellWidth = colWidths[i] - cellPadding * 2;
            const lines = pdf.splitTextToSize(cell || '', cellWidth);
            return lines.length;
          }));
          const dynamicRowHeight = Math.max(rowHeight, maxLines * 4 + 4);

          checkPageBreak(dynamicRowHeight);
          
          pdf.setDrawColor(229, 231, 235);
          pdf.rect(margin, currentY, contentWidth, dynamicRowHeight, 'S');

          xOffset = margin;
          row.forEach((cell, i) => {
            const cellWidth = colWidths[i] - cellPadding * 2;
            const lines = pdf.splitTextToSize(cell || '', cellWidth);
            pdf.text(lines, xOffset + cellPadding, currentY + 4);
            if (i < row.length - 1) {
              pdf.line(xOffset + colWidths[i], currentY, xOffset + colWidths[i], currentY + dynamicRowHeight);
            }
            xOffset += colWidths[i];
          });
          currentY += dynamicRowHeight;
        });

        return currentY;
      };

      // Section 1: Extracted Marathi Text
      pdf.setFontSize(12);
      pdf.setFont('helvetica', 'bold');
      pdf.setTextColor(79, 70, 229);
      pdf.text('EXTRACTED MARATHI TEXT', margin, y);
      y += 6;
      pdf.setTextColor(0, 0, 0);

      const textRows = parseTextToRows(extractedText);
      const marathiTableData = textRows.map((line, i) => [(i + 1).toString(), line]);
      y = drawTable(['#', 'Marathi Text'], marathiTableData, y);
      y += 10;

      // Section 2: English Translation (if available)
      if (translationResult?.translation) {
        checkPageBreak(20);
        pdf.setFontSize(12);
        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(79, 70, 229);
        pdf.text('ENGLISH TRANSLATION', margin, y);
        y += 6;
        pdf.setTextColor(0, 0, 0);

        const translationRows = parseTextToRows(translationResult.translation);
        const translationTableData = translationRows.map((line, i) => [(i + 1).toString(), line]);
        y = drawTable(['#', 'Translation'], translationTableData, y);
        y += 10;

        // Section 3: Word Meanings (if available)
        if (translationResult.wordMeanings && translationResult.wordMeanings.length > 0) {
          checkPageBreak(20);
          pdf.setFontSize(12);
          pdf.setFont('helvetica', 'bold');
          pdf.setTextColor(79, 70, 229);
          pdf.text('WORD MEANINGS', margin, y);
          y += 6;
          pdf.setTextColor(0, 0, 0);

          const meaningsTableData = translationResult.wordMeanings.map((item, i) => 
            [(i + 1).toString(), item.word, item.meaning]
          );
          y = drawTable(['#', 'Marathi Word', 'English Meaning'], meaningsTableData, y);
        }
      }

      // Footer on all pages
      const totalPages = pdf.getNumberOfPages();
      for (let i = 1; i <= totalPages; i++) {
        pdf.setPage(i);
        pdf.setFontSize(8);
        pdf.setTextColor(128, 128, 128);
        pdf.text(`Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - 10, { align: 'center' });
      }

      const fileName = `marathi-ocr-${new Date().toISOString().split('T')[0]}.pdf`;
      pdf.save(fileName);
      
      updateStepStatus(4, true);
      
      toast({
        title: "PDF exported",
        description: fileName,
      });
    } catch (error) {
      console.error('PDF export error:', error);
      toast({
        title: "Export failed",
        description: "Could not create PDF file",
        variant: "destructive"
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-secondary">
      {/* Hero Header */}
      <div className="hero-gradient text-primary-foreground px-4 pt-8 pb-16 relative">
        <div className="max-w-4xl mx-auto relative z-10">
          {/* Title */}
          <div className="text-center mb-8 animate-fade-in">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/10 backdrop-blur-sm mb-4">
              <Sparkles className="w-4 h-4" />
              <span className="text-sm font-medium">AI-Powered OCR</span>
            </div>
            <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-3 font-display">
              मराठी OCR
            </h1>
            <p className="text-lg text-white/80 max-w-md mx-auto">
              Extract, translate & export Marathi text with AI precision
            </p>
          </div>

          {/* Progress Steps */}
          <div className="flex justify-center gap-3 mb-6 animate-fade-in" style={{ animationDelay: '0.1s' }}>
            {steps.map((step) => (
              <div 
                key={step.id}
                className={`
                  flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-medium transition-all duration-300
                  ${step.completed 
                    ? 'bg-white text-primary shadow-lg' 
                    : step.active 
                    ? 'bg-white/20 text-white backdrop-blur-sm border border-white/30' 
                    : 'bg-white/10 text-white/60 backdrop-blur-sm'
                  }
                `}
              >
                <span className={`
                  w-6 h-6 rounded-full flex items-center justify-center text-xs
                  ${step.completed 
                    ? 'bg-primary text-white' 
                    : step.active
                    ? 'bg-white/20'
                    : 'bg-white/10'
                  }
                `}>
                  {step.completed ? <Check className="w-3.5 h-3.5" /> : step.id}
                </span>
                <span className="hidden sm:inline">{step.title}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto px-4 -mt-8 pb-12">
        <div className="space-y-5">
          {/* Upload Section */}
          <Card className="card-premium rounded-3xl overflow-hidden border-0 animate-fade-in-up" style={{ animationDelay: '0.2s' }}>
            <CardContent className="p-6">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-2xl bg-gradient-primary flex items-center justify-center shadow-button flex-shrink-0">
                  <ImageIcon className="w-6 h-6 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-semibold text-foreground mb-1">Upload Image</h3>
                  <p className="text-sm text-muted-foreground mb-4">Select a PNG or JPG with Marathi text</p>
                  
                  <label className="relative block">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                    <div className="border-2 border-dashed border-border rounded-2xl p-6 text-center hover:border-primary hover:bg-primary/5 transition-all duration-300 cursor-pointer">
                      <Upload className="w-8 h-8 text-muted-foreground mx-auto mb-2" />
                      <p className="text-sm font-medium text-foreground">Click or drag to upload</p>
                      <p className="text-xs text-muted-foreground mt-1">PNG, JPG up to 10MB</p>
                    </div>
                  </label>

                  {previewUrl && (
                    <div className="mt-4 relative rounded-2xl overflow-hidden border border-border">
                      <img
                        src={previewUrl}
                        alt="Uploaded image"
                        className="w-full max-h-64 object-contain bg-muted/50"
                      />
                      <div className="absolute top-3 right-3">
                        <span className="px-3 py-1 rounded-full bg-success text-success-foreground text-xs font-medium">
                          Ready
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* OCR Button */}
          {selectedFile && !extractedText && (
            <Card className="card-premium rounded-3xl overflow-hidden border-0 animate-fade-in-up" style={{ animationDelay: '0.3s' }}>
              <CardContent className="p-6">
                <Button
                  onClick={performOCR}
                  disabled={isProcessing}
                  className="w-full h-14 rounded-2xl bg-gradient-primary hover:opacity-90 text-lg font-semibold btn-glow"
                  size="lg"
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-5 h-5 mr-3 animate-spin" />
                      Extracting with AI...
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-5 h-5 mr-3" />
                      Extract Text with AI
                    </>
                  )}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Extracted Text Section */}
          {extractedText && (
            <>
              <Card className="card-premium rounded-3xl overflow-hidden border-0 animate-fade-in-up">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-primary flex items-center justify-center">
                        <FileText className="w-5 h-5 text-white" />
                      </div>
                      <div>
                        <h3 className="font-semibold text-foreground">Extracted Text</h3>
                        <p className="text-xs text-muted-foreground">{extractedText.length} characters • {parseTextToRows(extractedText).length} lines</p>
                      </div>
                    </div>
                    <Button
                      onClick={copyToClipboard}
                      variant="outline"
                      size="sm"
                      className="rounded-xl gap-2"
                    >
                      <Copy className="w-4 h-4" />
                      Copy
                    </Button>
                  </div>
                  
                  <Textarea
                    value={extractedText}
                    onChange={(e) => handleTextChange(e.target.value)}
                    placeholder="Extracted Marathi text..."
                    className="min-h-32 font-devanagari text-lg leading-relaxed rounded-2xl border-border focus:border-primary resize-none"
                  />
                </CardContent>
              </Card>

              {/* Translation Section */}
              <Card className="card-premium rounded-3xl overflow-hidden border-0 animate-fade-in-up">
                <CardContent className="p-0">
                  <button
                    onClick={() => setShowTranslation(!showTranslation)}
                    className="w-full flex items-center justify-between p-6 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-accent/20 flex items-center justify-center">
                        <Languages className="w-5 h-5 text-accent" />
                      </div>
                      <div className="text-left">
                        <h3 className="font-semibold text-foreground">Translation & Meanings</h3>
                        <p className="text-xs text-muted-foreground">English translation with vocabulary</p>
                      </div>
                    </div>
                    <div className={`w-8 h-8 rounded-full bg-muted flex items-center justify-center transition-transform duration-300 ${showTranslation ? 'rotate-180' : ''}`}>
                      <ChevronDown className="w-4 h-4 text-muted-foreground" />
                    </div>
                  </button>
                  
                  {showTranslation && (
                    <div className="px-6 pb-6 space-y-4 animate-fade-in">
                      {!translationResult ? (
                        <Button
                          onClick={translateText}
                          disabled={isTranslating}
                          variant="secondary"
                          className="w-full h-12 rounded-xl"
                          size="lg"
                        >
                          {isTranslating ? (
                            <>
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Translating...
                            </>
                          ) : (
                            <>
                              <Languages className="w-4 h-4 mr-2" />
                              Translate with Word Meanings
                            </>
                          )}
                        </Button>
                      ) : (
                        <div className="space-y-4">
                          <div className="p-4 bg-muted rounded-2xl">
                            <div className="flex items-center gap-2 mb-2">
                              <Languages className="w-4 h-4 text-muted-foreground" />
                              <span className="text-sm font-medium text-muted-foreground">English Translation</span>
                            </div>
                            <p className="text-foreground leading-relaxed">{translationResult.translation}</p>
                          </div>

                          {translationResult.wordMeanings.length > 0 && (
                            <div className="p-4 bg-muted rounded-2xl">
                              <div className="flex items-center gap-2 mb-3">
                                <BookOpen className="w-4 h-4 text-muted-foreground" />
                                <span className="text-sm font-medium text-muted-foreground">Vocabulary</span>
                              </div>
                              <div className="grid gap-2">
                                {translationResult.wordMeanings.map((item, index) => (
                                  <div 
                                    key={index} 
                                    className="flex items-center gap-3 p-3 bg-card rounded-xl border border-border"
                                  >
                                    <span className="font-medium text-primary font-devanagari min-w-20">
                                      {item.word}
                                    </span>
                                    <span className="text-muted-foreground">→</span>
                                    <span className="text-foreground">{item.meaning}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <Button
                            onClick={translateText}
                            disabled={isTranslating}
                            variant="ghost"
                            size="sm"
                            className="rounded-xl"
                          >
                            {isTranslating ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Languages className="w-4 h-4 mr-2" />}
                            Translate Again
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Export Section */}
              <Card className="card-premium rounded-3xl overflow-hidden border-0 animate-fade-in-up">
                <CardContent className="p-6">
                  <div className="flex items-start gap-4 mb-5">
                    <div className="w-10 h-10 rounded-xl bg-success/20 flex items-center justify-center">
                      <Download className="w-5 h-5 text-success" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-foreground">Export Data</h3>
                      <p className="text-sm text-muted-foreground">
                        Download as Excel or PDF {translationResult ? 'with translations' : ''}
                      </p>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <Button
                      onClick={exportToExcel}
                      className="h-14 rounded-2xl bg-gradient-primary hover:opacity-90 text-base font-semibold btn-glow"
                      size="lg"
                    >
                      <FileSpreadsheet className="w-5 h-5 mr-2" />
                      Excel (.xlsx)
                    </Button>
                    <Button
                      onClick={exportToPDF}
                      variant="outline"
                      className="h-14 rounded-2xl text-base font-semibold border-2 hover:bg-muted"
                      size="lg"
                    >
                      <FileDown className="w-5 h-5 mr-2" />
                      PDF
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </>
          )}

          {/* Manual Input Option */}
          {!extractedText && !selectedFile && (
            <Card className="card-premium rounded-3xl overflow-hidden border-0 animate-fade-in-up" style={{ animationDelay: '0.3s' }}>
              <CardContent className="p-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center">
                    <FileText className="w-5 h-5 text-muted-foreground" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-foreground">Manual Input</h3>
                    <p className="text-sm text-muted-foreground">Type or paste Marathi text directly</p>
                  </div>
                </div>
                <Textarea
                  value={extractedText}
                  onChange={(e) => handleTextChange(e.target.value)}
                  placeholder="मराठी मजकूर येथे टाइप करा..."
                  className="min-h-24 font-devanagari text-lg leading-relaxed rounded-2xl border-border focus:border-primary resize-none"
                />
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

export default MarathiOCR;
