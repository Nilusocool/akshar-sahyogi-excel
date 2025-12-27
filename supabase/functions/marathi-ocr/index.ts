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
    const { imageBase64, action, text } = requestBody;
    
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY is not configured");
      throw new Error("AI service is not configured");
    }

    console.log(`Processing ${action} request...`);

    let messages: any[];

    if (action === "ocr") {
      if (!imageBase64) {
        throw new Error("Image is required for OCR");
      }
      // OCR: Extract Marathi text from image
      messages = [
        {
          role: "system",
          content: `You are an expert OCR system specialized in reading Marathi (मराठी) text from images. 
Your task is to:
1. Carefully examine the image and extract ALL Marathi text visible
2. Preserve the original formatting, line breaks, and structure as much as possible
3. Return ONLY the extracted Marathi text, nothing else
4. If there are multiple sections or paragraphs, maintain their separation
5. If you cannot read any text clearly, indicate that specific portion with [unclear]
6. Do not translate or modify the text - extract it exactly as written

Important: Return ONLY the Marathi text content. Do not add any explanations, headers, or commentary.`
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Extract all Marathi text from this image. Return only the extracted text, maintaining original formatting."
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
      // Translation: Marathi to English
      messages = [
        {
          role: "system",
          content: `You are an expert translator specializing in Marathi to English translation.
Your task is to:
1. Translate the provided Marathi text accurately to English
2. Preserve the meaning and nuance of the original text
3. Maintain paragraph structure and formatting
4. Return ONLY the English translation, nothing else
5. If certain words or phrases are names or proper nouns, keep them as-is or transliterate them

Important: Return ONLY the English translation. Do not add explanations or the original text.`
        },
        {
          role: "user",
          content: `Translate this Marathi text to English:\n\n${text}`
        }
      ];
    } else {
      throw new Error("Invalid action. Use 'ocr' or 'translate'");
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
