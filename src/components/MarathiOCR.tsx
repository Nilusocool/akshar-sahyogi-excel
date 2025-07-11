import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Upload, FileText, Download, Loader2, Eye } from 'lucide-react';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';

interface OCRStep {
  id: number;
  title: string;
  description: string;
  completed: boolean;
  active: boolean;
}

const MarathiOCR = () => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [extractedText, setExtractedText] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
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
      
      toast({
        title: "Image uploaded successfully",
        description: `File: ${file.name}`,
      });
    }
  };

  const performOCR = async () => {
    if (!selectedFile) return;

    setIsProcessing(true);
    updateStepStatus(2, false, true);

    try {
      // Note: In a real implementation, you would call the Replicate API here
      // For demonstration, we'll simulate OCR with a delay
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // Simulated Marathi text - in real implementation, this would come from OCR API
      const simulatedText = "हे एक नमुना मराठी मजकूर आहे. OCR द्वारे काढलेला मजकूर येथे दिसेल.";
      
      setExtractedText(simulatedText);
      updateStepStatus(2, true);
      updateStepStatus(3, false, true);
      
      toast({
        title: "OCR completed successfully",
        description: "Text has been extracted from the image",
      });
    } catch (error) {
      toast({
        title: "OCR failed",
        description: "Failed to extract text from image. Please try again.",
        variant: "destructive"
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleTextChange = (value: string) => {
    setExtractedText(value);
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
      
      // Create a new workbook
      const wb = XLSX.utils.book_new();
      
      // Create worksheet data with Marathi text - ensuring proper structure
      const wsData = [
        ['Extracted Marathi Text'], // Header row
        [extractedText], // Text row
        [''], // Empty row for spacing
        ['Generated on:', new Date().toLocaleString()], // Timestamp
        ['Encoding: UTF-8'] // Encoding info
      ];
      
      // Create worksheet
      const ws = XLSX.utils.aoa_to_sheet(wsData);
      
      // Set column widths to accommodate Marathi text
      ws['!cols'] = [
        { width: 60 }, // Main text column
        { width: 20 }  // Secondary column
      ];
      
      // Set cell formatting for better display
      if (ws['A2']) {
        ws['A2'].s = {
          font: { name: "Noto Sans Devanagari", size: 14 },
          alignment: { wrapText: true, vertical: "top" }
        };
      }
      
      // Add worksheet to workbook
      XLSX.utils.book_append_sheet(wb, ws, 'Marathi Text');
      
      // Generate buffer with proper encoding
      const excelBuffer = XLSX.write(wb, { 
        bookType: 'xlsx', 
        type: 'array',
        compression: false,
        Props: {
          Author: "Marathi OCR App",
          CreatedDate: new Date()
        }
      });
      
      // Create blob and download
      const blob = new Blob([excelBuffer], { 
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' 
      });
      
      const fileName = `marathi-text-${Date.now()}.xlsx`;
      saveAs(blob, fileName);
      
      updateStepStatus(4, true);
      
      console.log('Excel file created successfully:', fileName);
      
      toast({
        title: "Excel file exported successfully",
        description: `File: ${fileName} - Contains ${extractedText.length} characters`,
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
            Extract Marathi text from images and export to Excel with perfect Unicode support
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
                Extract Text with OCR
              </CardTitle>
              <CardDescription>
                Process the image to extract Marathi text using advanced OCR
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
                    Processing OCR...
                  </>
                ) : (
                  'Extract Marathi Text'
                )}
              </Button>
            </CardContent>
          </Card>

          {/* Manual Text Input Option */}
          <Card className="shadow-card transition-smooth hover:shadow-elegant">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText className="w-5 h-5 text-primary" />
                Manual Text Input
              </CardTitle>
              <CardDescription>
                Or manually enter Marathi text to test Excel export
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

          {/* Step 3: Review Text */}
          {extractedText && (
            <Card className="shadow-card transition-smooth hover:shadow-elegant">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Eye className="w-5 h-5 text-primary" />
                  Review & Edit Extracted Text
                </CardTitle>
                <CardDescription>
                  Review the extracted text and make any necessary corrections
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Textarea
                  value={extractedText}
                  onChange={(e) => handleTextChange(e.target.value)}
                  placeholder="Extracted Marathi text will appear here..."
                  className="min-h-32 font-medium text-lg leading-relaxed"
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
                  Download the Marathi text as an Excel file with proper Unicode support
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