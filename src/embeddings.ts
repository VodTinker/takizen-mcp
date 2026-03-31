// src/embeddings.ts
import OpenAI from 'openai'

const EMBEDDING_MODEL = 'qwen/qwen3-embedding-8b'
const QUERY_INSTRUCTION = 'Instruct: Given a user query, retrieve the most relevant memory\nQuery: '

export async function generateEmbedding(
  apiKey: string,
  text: string,
  type: 'query' | 'document' = 'document'
): Promise<number[]> {
  const openai = new OpenAI({
    apiKey,
    baseURL: 'https://openrouter.ai/api/v1',
  })
  const input = type === 'query' ? `${QUERY_INSTRUCTION}${text}` : text
  const response = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input,
  })
  return response.data[0].embedding
}
