# packages/ai-services/src/alibaba/

## Responsibility
Alibaba provider mode, base URL, and HTTP helpers for chat-adjacent media.

## Design
Token Plan fails closed in production: `sk-sp-` keys and Token Plan hosts are rejected when `NODE_ENV=production`. Model Studio is the production path.

## Flow
`resolveAlibabaProviderConfig` picks the origin. `http.ts` calls DashScope-compatible endpoints for TTS, ASR, images, and video.

## Integration
Chat models go through the registry's OpenAI-compatible client. This folder is the native HTTP path.
