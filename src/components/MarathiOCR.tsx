import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Upload, FileText, Download, Loader2, Eye, Languages, Copy, BookOpen, ChevronDown, ChevronUp } from 'lucide-react';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { supabase } from '@/integrations/supabase/client';

interface OCRStep {
  id: number;
  title: string;
  description: string;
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
    { id: 1, title: 'Upload Image', description: 'Select a Marathi text image', completed: false, active: true },
    { id: 2, title: 'Run OCR', description: 'Extract text from image', completed: false, active: false },
    { id: 3, title: 'Review Text', description: 'Edit extracted text', completed: false, active: false },
    { id: 4, title: 'Export Excel', description: 'Download as .xlsx file', completed: false, active: false },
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
      // Fallback for older browsers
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
        title: "Image uploaded successfully",
        description: `File: ${file.name}`,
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
      
      console.log('Sending image to OCR service...');
      
      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { 
          imageBase64: base64Image,
          action: 'ocr'
        }
      });

      if (error) {
        console.error('OCR function error:', error);
        throw new Error(error.message || 'OCR processing failed');
      }

      if (!data.success) {
        throw new Error(data.error || 'Failed to extract text');
      }

      console.log('OCR completed, extracted text length:', data.result.length);
      
      setExtractedText(data.result);
      updateStepStatus(2, true);
      updateStepStatus(3, false, true);
      
      toast({
        title: "OCR completed successfully",
        description: `Extracted ${data.result.length} characters from the image`,
      });
    } catch (error) {
      console.error('OCR error:', error);
      
      let errorMessage = "Failed to extract text from image.";
      if (error instanceof Error) {
        if (error.message.includes('Rate limit')) {
          errorMessage = "Rate limit exceeded. Please wait a moment and try again.";
        } else if (error.message.includes('credits')) {
          errorMessage = "AI credits exhausted. Please add credits to continue.";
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
      console.log('Sending text for translation...');
      
      const { data, error } = await supabase.functions.invoke('marathi-ocr', {
        body: { 
          text: extractedText,
          action: 'translate'
        }
      });

      if (error) {
        console.error('Translation function error:', error);
        throw new Error(error.message || 'Translation failed');
      }

      if (!data.success) {
        throw new Error(data.error || 'Failed to translate text');
      }

      console.log('Translation completed:', data.result);
      
      // Parse the JSON response
      try {
        const parsed = JSON.parse(data.result);
        setTranslationResult({
          translation: parsed.translation || data.result,
          wordMeanings: parsed.wordMeanings || []
        });
      } catch {
        // If parsing fails, use the raw result
        setTranslationResult({
          translation: data.result,
          wordMeanings: []
        });
      }
      
      setShowTranslation(true);
      
      toast({
        title: "Translation completed",
        description: "Marathi text has been translated to English with word meanings",
      });
    } catch (error) {
      console.error('Translation error:', error);
      
      let errorMessage = "Failed to translate text.";
      if (error instanceof Error) {
        if (error.message.includes('Rate limit')) {
          errorMessage = "Rate limit exceeded. Please wait a moment and try again.";
        } else if (error.message.includes('credits')) {
          errorMessage = "AI credits exhausted. Please add credits to continue.";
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
      console.log('Exporting text to Excel:', extractedText);
      
      const wb = XLSX.utils.book_new();
      
      const wsData: (string | undefined)[][] = [
        ['Extracted Marathi Text'],
        [extractedText],
        [''],
      ];

      // Add translation if available
      if (translationResult?.translation) {
        wsData.push(['English Translation']);
        wsData.push([translationResult.translation]);
        wsData.push(['']);
        
        // Add word meanings
        if (translationResult.wordMeanings.length > 0) {
          wsData.push(['Word Meanings']);
          wsData.push(['Marathi Word', 'English Meaning']);
          translationResult.wordMeanings.forEach(({ word, meaning }) => {
            wsData.push([word, meaning]);
          });
          wsData.push(['']);
        }
      }

      wsData.push(['Generated on:', new Date().toLocaleString()]);
      wsData.push(['Encoding: UTF-8']);
      
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      
      ws['!cols'] = [
        { width: 80 },
        { width: 40 }
      ];
      
      XLSX.utils.book_append_sheet(wb, ws, 'Marathi Text');
      
      const excelBuffer = XLSX.write(wb, { 
        bookType: 'xlsx', 
        type: 'array',
        compression: false,
        Props: {
          Author: "Marathi OCR App",
          CreatedDate: new Date()
        }
      });
      
      const blob = new Blob([excelBuffer], { 
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' 
      });
      
      const fileName = `marathi-text-${Date.now()}.xlsx`;
      saveAs(blob, fileName);
      
      updateStepStatus(4, true);
      
      console.log('Excel file created successfully:', fileName);
      
      toast({
        title: "Excel file exported successfully",
        description: `File: ${fileName}`,
      });
    } catch (error) {
      console.error('Excel export error:', error);
      toast({
        title: "Export failed",
        description: "Failed to create Excel file. Please try again.",
        variant: "destructive"
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-secondary py-8 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold bg-gradient-primary bg-clip-text text-transparent mb-4">
            मराठी OCR to Excel
          </h1>
          <p className="text-muted-foreground text-lg">
            AI-powered Marathi text extraction with translation and Excel export
          </p>
        </div>

        {/* Progress Steps */}
        <div className="mb-8">
          <div className="flex justify-between items-center">
            {steps.map((step, index) => (
              <div key={step.id} className="flex items-center">
                <div className={`
                  flex items-center justify-center w-10 h-10 rounded-full border-2 transition-smooth
                  ${step.completed 
                    ? 'bg-primary border-primary text-primary-foreground' 
                    : step.active 
                    ? 'border-primary text-primary' 
                    : 'border-muted text-muted-foreground'
                  }
                `}>
                  {step.completed ? '✓' : step.id}
                </div>
                {index < steps.length - 1 && (
                  <div className={`
                    h-1 w-20 ml-4 transition-smooth
                    ${step.completed ? 'bg-primary' : 'bg-muted'}
                  `} />
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-between mt-2">
            {steps.map(step => (
              <div key={step.id} className="text-center">
                <p className="text-sm font-medium">{step.title}</p>
                <p className="text-xs text-muted-foreground">{step.description}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-6">
          {/* Step 1: Upload Image */}
          <Card className="shadow-card transition-smooth hover:shadow-elegant">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="w-5 h-5 text-primary" />
                Upload Marathi Text Image
              </CardTitle>
              <CardDescription>
                Select a PNG or JPG image containing Marathi text
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="block w-full text-sm text-muted-foreground file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-accent file:text-accent-foreground hover:file:bg-accent/80 transition-smooth"
                />
                {previewUrl && (
                  <div className="border border-border rounded-lg p-4">
                    <p className="text-sm font-medium mb-2 flex items-center gap-2">
                      <Eye className="w-4 h-4" />
                      Image Preview:
                    </p>
                    <img
                      src={previewUrl}
                      alt="Uploaded image"
                      className="max-w-full max-h-64 object-contain rounded-lg"
                    />
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Step 2: Run OCR */}
          <Card className="shadow-card transition-smooth hover:shadow-elegant">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-primary" />
                Extract Text with AI OCR
              </CardTitle>
              <CardDescription>
                Process the image using AI to extract Marathi text
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                onClick={performOCR}
                disabled={!selectedFile || isProcessing}
                className="w-full bg-gradient-primary hover:opacity-90 transition-smooth"
                size="lg"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Extracting with AI...
                  </>
                ) : (
                  'Extract Marathi Text'
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Step 3: Review Text */}
          {extractedText && (
            <Card className="shadow-card transition-smooth hover:shadow-elegant">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Eye className="w-5 h-5 text-primary" />
                  Review & Edit Extracted Text
                </CardTitle>
                <CardDescription>
                  Review the extracted text, copy it, or translate it
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <Textarea
                  value={extractedText}
                  onChange={(e) => handleTextChange(e.target.value)}
                  placeholder="Extracted Marathi text will appear here..."
                  className="min-h-32 font-medium text-lg leading-relaxed"
                  style={{ fontFamily: '"Noto Sans Devanagari", "Mangal", serif' }}
                />
                
                {/* Action Buttons */}
                <div className="flex gap-3">
                  <Button
                    onClick={copyToClipboard}
                    variant="outline"
                    className="flex-1"
                    size="lg"
                  >
                    <Copy className="w-4 h-4 mr-2" />
                    Copy Text
                  </Button>
                </div>

                {/* Translation Section - Collapsible */}
                <div className="border border-border rounded-lg overflow-hidden">
                  <button
                    onClick={() => setShowTranslation(!showTranslation)}
                    className="w-full flex items-center justify-between p-4 bg-muted/50 hover:bg-muted transition-smooth"
                  >
                    <div className="flex items-center gap-2">
                      <Languages className="w-5 h-5 text-primary" />
                      <span className="font-medium">Translation & Word Meanings</span>
                      <span className="text-xs text-muted-foreground">(Optional)</span>
                    </div>
                    {showTranslation ? (
                      <ChevronUp className="w-5 h-5" />
                    ) : (
                      <ChevronDown className="w-5 h-5" />
                    )}
                  </button>
                  
                  {showTranslation && (
                    <div className="p-4 space-y-4">
                      {!translationResult ? (
                        <Button
                          onClick={translateText}
                          disabled={isTranslating || !extractedText.trim()}
                          variant="secondary"
                          className="w-full"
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
                              Translate to English with Word Meanings
                            </>
                          )}
                        </Button>
                      ) : (
                        <div className="space-y-4">
                          {/* English Translation */}
                          <div className="p-4 bg-muted rounded-lg">
                            <p className="text-sm font-medium mb-2 flex items-center gap-2">
                              <Languages className="w-4 h-4" />
                              English Translation:
                            </p>
                            <p className="text-base leading-relaxed">{translationResult.translation}</p>
                          </div>

                          {/* Word Meanings */}
                          {translationResult.wordMeanings.length > 0 && (
                            <div className="p-4 bg-muted rounded-lg">
                              <p className="text-sm font-medium mb-3 flex items-center gap-2">
                                <BookOpen className="w-4 h-4" />
                                Word Meanings:
                              </p>
                              <div className="grid gap-2">
                                {translationResult.wordMeanings.map((item, index) => (
                                  <div 
                                    key={index} 
                                    className="flex items-center gap-3 p-2 bg-background rounded border border-border"
                                  >
                                    <span 
                                      className="font-medium text-primary min-w-24"
                                      style={{ fontFamily: '"Noto Sans Devanagari", "Mangal", serif' }}
                                    >
                                      {item.word}
                                    </span>
                                    <span className="text-muted-foreground">→</span>
                                    <span>{item.meaning}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Translate Again Button */}
                          <Button
                            onClick={translateText}
                            disabled={isTranslating}
                            variant="outline"
                            size="sm"
                          >
                            {isTranslating ? (
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                            ) : (
                              <Languages className="w-4 h-4 mr-2" />
                            )}
                            Translate Again
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Manual Text Input Option */}
          {!extractedText && (
            <Card className="shadow-card transition-smooth hover:shadow-elegant">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-primary" />
                  Manual Text Input
                </CardTitle>
                <CardDescription>
                  Or manually enter Marathi text if you don't have an image
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={extractedText}
                  onChange={(e) => handleTextChange(e.target.value)}
                  placeholder="मराठी मजकूर येथे टाइप करा... (Type Marathi text here...)"
                  className="min-h-24 font-medium text-lg leading-relaxed"
                  style={{ fontFamily: '"Noto Sans Devanagari", "Mangal", serif' }}
                />
              </CardContent>
            </Card>
          )}

          {/* Step 4: Export to Excel */}
          {extractedText && (
            <Card className="shadow-card transition-smooth hover:shadow-elegant">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Download className="w-5 h-5 text-primary" />
                  Export to Excel
                </CardTitle>
                <CardDescription>
                  Download the Marathi text {translationResult ? 'with translation and word meanings ' : ''}as an Excel file
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  onClick={exportToExcel}
                  className="w-full bg-gradient-primary hover:opacity-90 transition-smooth"
                  size="lg"
                >
                  <Download className="w-4 h-4 mr-2" />
                  Download Excel File
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

export default MarathiOCR;
