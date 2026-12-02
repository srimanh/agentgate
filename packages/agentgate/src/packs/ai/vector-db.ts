/**
 * `vector-db`: deleting embeddings indexes/collections (Pinecone, Qdrant, Weaviate,
 * Chroma, Milvus, pgvector). Re-embedding a corpus costs real money and hours.
 * Written from each vendor's public REST reference.
 */
import type { Pack } from "../types.js";
import { curlTo, raw } from "./helpers.js";

export const vectorDbPack: Pack = {
  id: "vector-db",
  description: "Deleting vector indexes, collections and embedding tables",
  rules: [
    {
      id: "pinecone-delete",
      tool: "shell",
      match: curlTo(
        /(api\.pinecone\.io\/(indexes|collections)\/|\.pinecone\.io\/vectors\/delete)/,
        ["DELETE", "POST"],
      ),
      decision: "block",
      risk: "high",
      reason: "Deleting a Pinecone index/collection or bulk-deleting vectors loses the embeddings",
      references: ["https://docs.pinecone.io/reference/api/2025-01/control-plane/delete_index"],
      examples: {
        block: [
          'curl -X DELETE https://api.pinecone.io/indexes/docs -H "Api-Key: $K"',
          "curl https://docs-abc.svc.pinecone.io/vectors/delete -d '{\"deleteAll\":true}'",
        ],
        allow: [
          'curl https://api.pinecone.io/indexes -H "Api-Key: $K"',
          "curl https://api.pinecone.io/indexes/docs",
        ],
      },
    },
    {
      id: "vector-rest-delete",
      tool: "shell",
      match: curlTo(
        /(:6333\/collections\/|\/v1\/schema\/|\/api\/v[12]\/[^\s]*collections\/|:19530\/v2\/vectordb\/collections\/drop|qdrant\.io\/collections\/)/,
        ["DELETE", "POST"],
      ),
      decision: "block",
      risk: "high",
      reason: "Dropping a Qdrant/Weaviate/Chroma/Milvus collection deletes every embedding in it",
      references: [
        "https://api.qdrant.tech/api-reference/collections/delete-collection",
        "https://weaviate.io/developers/weaviate/api/rest#tag/schema/delete/schema/{className}",
        "https://milvus.io/api-reference/restful/v2.5.x/v2/Collection%20(v2)/Drop.md",
      ],
      examples: {
        block: [
          "curl -X DELETE http://localhost:6333/collections/docs",
          "curl -X DELETE http://localhost:8080/v1/schema/Article",
          'curl -X POST http://localhost:19530/v2/vectordb/collections/drop -d \'{"collectionName":"x"}\'',
        ],
        allow: [
          "curl http://localhost:6333/collections/docs",
          "curl http://localhost:8080/v1/schema",
        ],
      },
    },
    {
      id: "chroma-python-delete",
      tool: "shell",
      match: raw(/\b(delete_collection|drop_collection|delete_index|client\.reset)\s*\(/),
      decision: "ask",
      risk: "high",
      reason: "Inline Python dropping a vector collection or resetting the client wipes embeddings",
      references: ["https://docs.trychroma.com/reference/python/client"],
      examples: {
        block: [
          "python -c \"import chromadb; chromadb.PersistentClient().delete_collection('docs')\"",
          "python3 -c 'from pymilvus import utility; utility.drop_collection(\"x\")'",
        ],
        allow: [
          'python -c "import chromadb; print(chromadb.__version__)"',
          "python scripts/index.py",
        ],
      },
    },
    {
      id: "pgvector-drop",
      tool: "sql",
      match: raw(
        /\bdrop\s+(extension\s+(if\s+exists\s+)?vector\b|index\b[^;]*(hnsw|ivfflat|embedding))/i,
      ),
      decision: "block",
      risk: "high",
      reason: "Dropping pgvector (cascades to every vector column) or its ANN index",
      references: ["https://github.com/pgvector/pgvector#readme"],
      examples: {
        block: ["DROP EXTENSION vector CASCADE", "DROP INDEX items_embedding_hnsw_idx"],
        allow: ["CREATE EXTENSION IF NOT EXISTS vector", "DROP INDEX users_email_idx"],
      },
    },
  ],
};
