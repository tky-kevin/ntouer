import type { CaptchaSolver } from '../../adapters/ntou/login.ts';

export function cloudflareOcr(ai: Ai): CaptchaSolver {
  return async (bytes, contentType) => {
    const binary = Array.from(bytes, (value) => String.fromCharCode(value)).join('');
    const result = await ai.run('@cf/google/gemma-4-26b-a4b-it', {
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: 'Transcribe the four alphanumeric characters in this image. Return exactly four uppercase characters, with no explanation or punctuation. If uncertain return UNKNOWN.',
            },
            {
              type: 'image_url',
              image_url: { url: `data:${contentType.split(';')[0]};base64,${btoa(binary)}` },
            },
          ],
        },
      ],
      temperature: 0,
      max_completion_tokens: 256,
      chat_template_kwargs: { enable_thinking: false },
    });
    const content = result.choices?.[0]?.message?.content?.trim() || '';
    console.log(
      JSON.stringify({
        event: 'ocr_result',
        keys: Object.keys(result),
        finish: result.choices?.[0]?.finish_reason,
        outputLength: content.length,
        formatValid: /^[A-Za-z0-9]{4}$/.test(content),
      }),
    );
    return content;
  };
}
