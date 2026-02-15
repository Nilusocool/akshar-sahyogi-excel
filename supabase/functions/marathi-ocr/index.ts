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

      // Build the edit prompt with original and new text
      const editInstructions = textEdits.map((edit: any, i: number) => 
        `Change ${i + 1}: Replace "${edit.originalText}" with "${edit.newText}" at position (${edit.originalPosition?.x || 'auto'},${edit.originalPosition?.y || 'auto'}). Keep exact same font family, size (${edit.fontSize}px), color (${edit.color}), weight, and alignment. The text may be in Marathi, Hindi, or English - preserve the script.`
      ).join("\n");

      console.log("Editing image with", textEdits.length, "changes");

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
                  text: `Edit this document image by replacing specific text. The text may be in Marathi (मराठी), Hindi (हिंदी), or English.

CRITICAL RULES:
- Replace ONLY the specified text, nothing else in the image changes
- The replacement text MUST match the original styling EXACTLY: same font, size, color, weight, position, alignment
- Render Devanagari script correctly for Marathi/Hindi replacements
- Background, layout, and all other elements must remain identical

TEXT REPLACEMENTS:
${editInstructions}`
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
          content: `You are an expert OCR system specialized in reading text from images, including Marathi (मराठी), Hindi (हिंदी), and English. 
Your task is to:
1. Carefully examine the image and extract ALL text visible (Marathi, Hindi, and English)
2. Preserve the original formatting, line breaks, and structure as much as possible
3. Return ONLY the extracted text, nothing else
4. If there are multiple sections or paragraphs, maintain their separation
5. If you cannot read any text clearly, indicate that specific portion with [unclear]
6. Do not translate or modify the text - extract it exactly as written
7. Correctly identify and render Devanagari script characters for both Marathi and Hindi

Important: Return ONLY the text content. Do not add any explanations, headers, or commentary.`
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract all text from this image. The text may be in Marathi, Hindi, English or a mix. Return only the extracted text, maintaining original formatting."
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
          content: `You detect text in images (Marathi, Hindi, English) and return JSON with pixel-accurate bounding boxes.

Return ONLY this JSON format (no markdown, no backticks):
{"regions":[{"id":"r1","text":"detected text","x":10,"y":20,"width":100,"height":25,"fontSize":16,"fontStyle":"sans-serif","color":"#000000"}]}

Rules:
- x,y = top-left corner in PIXELS relative to the image's natural resolution
- width,height = exact bounding box dimensions in pixels covering the text tightly
- Carefully measure positions - boxes must align precisely over the text
- Limit to max 15 most important text regions
- Merge nearby words on the same line into single regions
- fontSize: approximate pixel size of the text
- fontStyle: serif, sans-serif, or monospace
- color: hex color of the text
- Return ONLY valid JSON, nothing else`
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Detect all text regions with pixel-accurate bounding boxes. The text may be in Marathi, Hindi, or English. Return compact JSON only."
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
      // Translation: Marathi/Hindi to English with word meanings
      messages = [
        {
          role: "system",
          content: `You are an expert translator specializing in Marathi and Hindi to English translation.
Your task is to:
1. Translate the provided text (Marathi, Hindi, or mixed) accurately to English
2. Identify important/key words and provide their individual meanings
3. Return a JSON response in this exact format:
{
  "translation": "The full English translation here",
  "wordMeanings": [
    {"word": "word_1", "meaning": "English meaning"},
    {"word": "word_2", "meaning": "English meaning"}
  ]
}

Rules:
- Include 5-10 key vocabulary words with meanings
- Focus on nouns, verbs, and important adjectives
- Support both Marathi and Hindi text
- Return ONLY valid JSON, no other text`
        },
        {
          role: "user",
          content: `Translate this text to English (it may contain Marathi, Hindi, or both):\n\n${text}`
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
        max_tokens: 8192,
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
        // Strip markdown code blocks if present
        let cleanResult = result.trim();
        if (cleanResult.startsWith("```")) {
          cleanResult = cleanResult.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/i, "");
        }
        
        // Also try to extract just the JSON object
        const jsonStart = cleanResult.indexOf('{');
        const jsonEnd = cleanResult.lastIndexOf('}');
        if (jsonStart !== -1 && jsonEnd > jsonStart) {
          cleanResult = cleanResult.substring(jsonStart, jsonEnd + 1);
        }
        
        console.log("Cleaned JSON length:", cleanResult.length);
        
        const parsed = JSON.parse(cleanResult);
        const regions = parsed.regions || [];
        
        console.log(`Parsed ${regions.length} text regions successfully`);
        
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
        
        // Try to extract individual region objects from truncated JSON
        try {
          const regionMatches = result.matchAll(/\{"id":"[^"]+","text":"[^"]*","x":\d+,"y":\d+,"width":\d+,"height":\d+,"fontSize":\d+,"fontStyle":"[^"]+","color":"[^"]+"\}/g);
          const extractedRegions = [];
          for (const match of regionMatches) {
            try {
              extractedRegions.push(JSON.parse(match[0]));
            } catch {}
          }
          
          if (extractedRegions.length > 0) {
            console.log(`Extracted ${extractedRegions.length} regions via regex fallback`);
            return new Response(
              JSON.stringify({ 
                success: true, 
                regions: extractedRegions,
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
            error: "Failed to parse text regions. Try with a simpler image.",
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
