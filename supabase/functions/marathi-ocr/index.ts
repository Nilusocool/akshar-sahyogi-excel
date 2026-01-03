import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const requestBody = await req.json();
    const { imageBase64, action, text, textEdits } = requestBody;
    
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY is not configured");
      throw new Error("AI service is not configured");
    }

    console.log(`Processing ${action} request...`);

    // Handle edit-image action separately (uses image generation)
    if (action === "edit-image") {
      if (!imageBase64 || !textEdits) {
        throw new Error("Image and text edits are required");
      }

      // Build the edit prompt describing what text changes to make
      const editInstructions = textEdits.map((edit: any, i: number) => 
        `Region ${i + 1}: Replace text with "${edit.text}" at position (${edit.originalPosition.x}, ${edit.originalPosition.y}), keep the exact same font style (${edit.style}), size (${edit.fontSize}px), and formatting.`
      ).join("\n");

      console.log("Editing image with instructions:", editInstructions);

      const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${LOVABLE_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "google/gemini-2.5-flash-image-preview",
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text: `Edit this document image by replacing the text exactly as specified below. 
CRITICAL: Keep the EXACT same font style, font size, text color, and formatting as the original text. 
The edited text must look like it was always part of the original document.
Only change the text content, nothing else.

Text changes to make:
${editInstructions}

Make sure:
- Font family remains identical
- Font size remains identical  
- Text color remains identical
- Text alignment remains identical
- Background and layout are unchanged`
                },
                {
                  type: "image_url",
                  image_url: {
                    url: imageBase64
                  }
                }
              ]
            }
          ],
          modalities: ["image", "text"]
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error("AI Gateway error:", response.status, errorText);
        
        if (response.status === 429) {
          return new Response(
            JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment.", success: false }),
            { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        if (response.status === 402) {
          return new Response(
            JSON.stringify({ error: "AI credits exhausted. Please add credits to continue.", success: false }),
            { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        
        throw new Error(`AI service error: ${response.status}`);
      }

      const data = await response.json();
      const imageUrl = data.choices?.[0]?.message?.images?.[0]?.image_url?.url;

      if (!imageUrl) {
        console.error("No image in AI response:", data);
        throw new Error("Failed to generate edited image");
      }

      console.log("Image edit completed successfully");

      return new Response(
        JSON.stringify({ 
          success: true, 
          imageUrl: imageUrl,
          action: action 
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let messages: any[];

    if (action === "ocr") {
      if (!imageBase64) {
        throw new Error("Image is required for OCR");
      }
      // OCR: Extract Marathi/English text from image
      messages = [
        {
          role: "system",
          content: `You are an expert OCR system specialized in reading text from images, including Marathi (मराठी) and English. 
Your task is to:
1. Carefully examine the image and extract ALL text visible (both Marathi and English)
2. Preserve the original formatting, line breaks, and structure as much as possible
3. Return ONLY the extracted text, nothing else
4. If there are multiple sections or paragraphs, maintain their separation
5. If you cannot read any text clearly, indicate that specific portion with [unclear]
6. Do not translate or modify the text - extract it exactly as written

Important: Return ONLY the text content. Do not add any explanations, headers, or commentary.`
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract all text from this image. Return only the extracted text, maintaining original formatting."
            },
            {
              type: "image_url",
              image_url: {
                url: imageBase64
              }
            }
          ]
        }
      ];
    } else if (action === "detect-regions") {
      if (!imageBase64) {
        throw new Error("Image is required for text detection");
      }
      // Detect text regions with bounding boxes
      messages = [
        {
          role: "system",
          content: `You are an expert OCR system that detects text regions in images.
Your task is to:
1. Identify all text regions/blocks in the image (both Marathi and English)
2. For each text block, estimate its position and size accurately
3. Return a JSON array with text regions

Return ONLY valid JSON in this exact format:
{
  "regions": [
    {
      "id": "region_1",
      "text": "Text content here",
      "x": 10,
      "y": 20,
      "width": 200,
      "height": 30,
      "fontSize": 16,
      "fontStyle": "serif",
      "color": "#000000"
    }
  ]
}

Guidelines:
- x, y are pixel coordinates from top-left of image
- width, height are dimensions of the text block in pixels
- fontSize is estimated font size in pixels
- fontStyle is "serif", "sans-serif", or "monospace" based on the font
- color is the hex color of the text
- Group text logically (headings, paragraphs, etc. as separate regions)
- Include ALL visible text regions
- Return ONLY valid JSON, no other text`
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Detect all text regions in this image. Return JSON with accurate position, size, font style, and content of each text block."
            },
            {
              type: "image_url",
              image_url: {
                url: imageBase64
              }
            }
          ]
        }
      ];
    } else if (action === "translate") {
      if (!text) {
        throw new Error("Text is required for translation");
      }
      // Translation: Marathi to English with word meanings
      messages = [
        {
          role: "system",
          content: `You are an expert translator specializing in Marathi to English translation.
Your task is to:
1. Translate the provided Marathi text accurately to English
2. Identify important/key Marathi words and provide their individual meanings
3. Return a JSON response in this exact format:
{
  "translation": "The full English translation here",
  "wordMeanings": [
    {"word": "मराठी_word_1", "meaning": "English meaning"},
    {"word": "मराठी_word_2", "meaning": "English meaning"}
  ]
}

Rules:
- Include 5-10 key vocabulary words with meanings
- Focus on nouns, verbs, and important adjectives
- Return ONLY valid JSON, no other text`
        },
        {
          role: "user",
          content: `Translate this Marathi text to English:\n\n${text}`
        }
      ];
    } else {
      throw new Error("Invalid action. Use 'ocr', 'translate', 'detect-regions', or 'edit-image'");
    }

    console.log("Calling Lovable AI Gateway with model: google/gemini-2.5-flash");

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: messages,
        max_tokens: 4096,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI Gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits exhausted. Please add credits to continue." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      throw new Error(`AI service error: ${response.status}`);
    }

    const data = await response.json();
    const result = data.choices?.[0]?.message?.content;

    if (!result) {
      console.error("No content in AI response:", data);
      throw new Error("No text extracted from image");
    }

    console.log(`${action} completed successfully. Result length: ${result.length} characters`);

    // Parse regions for detect-regions action
    if (action === "detect-regions") {
      try {
        // Strip markdown code blocks if present (```json ... ```)
        let cleanResult = result.trim();
        if (cleanResult.startsWith("```")) {
          // Remove opening ```json or ``` and closing ```
          cleanResult = cleanResult.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/i, "");
        }
        
        console.log("Cleaned JSON for parsing:", cleanResult.substring(0, 200) + "...");
        
        const parsed = JSON.parse(cleanResult);
        const regions = parsed.regions || [];
        
        console.log(`Parsed ${regions.length} text regions`);
        
        return new Response(
          JSON.stringify({ 
            success: true, 
            regions: regions,
            action: action 
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      } catch (parseError) {
        console.error("Failed to parse regions JSON:", parseError);
        console.error("Raw result:", result.substring(0, 500));
        
        // Try to extract JSON from the response using regex
        try {
          const jsonMatch = result.match(/\{[\s\S]*"regions"[\s\S]*\}/);
          if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            const regions = parsed.regions || [];
            console.log(`Extracted ${regions.length} regions via regex fallback`);
            return new Response(
              JSON.stringify({ 
                success: true, 
                regions: regions,
                action: action 
              }),
              { headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }
        } catch (regexError) {
          console.error("Regex extraction also failed:", regexError);
        }
        
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: "Failed to parse text regions",
            regions: [],
            action: action 
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    return new Response(
      JSON.stringify({ 
        success: true, 
        result: result.trim(),
        action: action 
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("Error in marathi-ocr function:", error);
    return new Response(
      JSON.stringify({ 
        error: error instanceof Error ? error.message : "An unexpected error occurred",
        success: false 
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
