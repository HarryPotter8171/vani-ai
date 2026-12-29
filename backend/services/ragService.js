import KnowledgeChunk from "../models/KnowledgeChunk.js";
import ProjectFile from "../models/ProjectFile.js";
import Project from "../models/Project.js";
import { parseAttachment } from "./fileParseService.js";
import { chunkText } from "./chunkingService.js";
import { cosineSimilarity, embedQuery, embedTexts, EMBEDDING_MODEL } from "./embeddingService.js";
import { CHAT_MODEL, getGeminiClient } from "./geminiClient.js";
import {
  generateOpenRouterText,
  hasOpenRouterKey,
  isBillingOrPermissionError,
} from "./openRouterHelper.js";

const MAX_EXTRACTED_STORE = 200_000;

async function extractTextForIndexing(attachment) {
  const parsed = await parseAttachment(attachment);

  if (parsed.text?.trim()) return parsed.text.trim();

  // PDFs / images: extract readable text for the KB via OpenRouter vision (for images)
  // or direct Gemini when OpenRouter is not configured.
  if (parsed.inlinePart) {
    const promptText =
      "Extract all readable text from this file for a knowledge base. Preserve headings, lists, and tables as plain text. Return only the extracted content.";
    const inlineMime = parsed.inlinePart?.inlineData?.mimeType || "";
    const inlineData = parsed.inlinePart?.inlineData?.data || "";
    if (hasOpenRouterKey() && inlineMime.startsWith("image/") && inlineData) {
      return generateOpenRouterText({
        prompt: promptText,
        imageDataUri: `data:${inlineMime};base64,${inlineData}`,
        temperature: 0.1,
        maxTokens: 2048,
      });
    }
    try {
      const response = await getGeminiClient().models.generateContent({
        model: CHAT_MODEL,
        contents: [
          {
            role: "user",
            parts: [{ text: promptText }, parsed.inlinePart],
          },
        ],
      });
      return (response.text || "").trim();
    } catch (err) {
      if (isBillingOrPermissionError(err)) {
        throw new Error(
          "Document OCR extraction is temporarily unavailable right now."
        );
      }
      throw err;
    }
  }

  return "";
}

async function refreshProjectStats(projectId) {
  const [fileCount, chunkCount] = await Promise.all([
    ProjectFile.countDocuments({ project: projectId }),
    KnowledgeChunk.countDocuments({ project: projectId }),
  ]);
  await Project.findByIdAndUpdate(projectId, {
    $set: { "stats.fileCount": fileCount, "stats.chunkCount": chunkCount },
  });
  return { fileCount, chunkCount };
}

/**
 * Parse → chunk → embed → persist knowledge chunks for one project file.
 */
export async function indexProjectFile(fileDoc, attachment) {
  const fileId = fileDoc._id;
  const projectId = fileDoc.project;

  await ProjectFile.findByIdAndUpdate(fileId, {
    status: "indexing",
    error: "",
  });

  try {
    const extracted = await extractTextForIndexing(attachment);
    if (!extracted) {
      throw new Error("No extractable text found in this file");
    }

    const storedText = extracted.slice(0, MAX_EXTRACTED_STORE);
    const chunks = chunkText(storedText);
    if (!chunks.length) throw new Error("Chunking produced no content");

    // Replace prior chunks for this file (re-index safe).
    await KnowledgeChunk.deleteMany({ file: fileId });

    const vectors = await embedTexts(chunks.map((c) => c.content));
    const docs = chunks.map((chunk, i) => ({
      project: projectId,
      file: fileId,
      user: fileDoc.user,
      fileName: fileDoc.name,
      chunkIndex: chunk.chunkIndex,
      content: chunk.content,
      tokenEstimate: chunk.tokenEstimate,
      embedding: vectors[i],
      embeddingModel: EMBEDDING_MODEL,
    }));

    // Insert in batches for large documents.
    const BATCH = 50;
    for (let i = 0; i < docs.length; i += BATCH) {
      await KnowledgeChunk.insertMany(docs.slice(i, i + BATCH), { ordered: true });
    }

    await ProjectFile.findByIdAndUpdate(fileId, {
      status: "ready",
      extractedText: storedText,
      chunkCount: docs.length,
      error: "",
    });

    await refreshProjectStats(projectId);
    return { chunkCount: docs.length };
  } catch (err) {
    await ProjectFile.findByIdAndUpdate(fileId, {
      status: "error",
      error: err.message || "Indexing failed",
      chunkCount: 0,
    });
    await KnowledgeChunk.deleteMany({ file: fileId });
    await refreshProjectStats(projectId);
    throw err;
  }
}

/**
 * Semantic search over a project's knowledge base.
 * Uses project-scoped vectors (scalable: never scans other projects).
 */
export async function searchKnowledgeBase(projectId, query, { topK = 6, maxChars = 8000 } = {}) {
  const q = String(query || "").trim();
  if (!q || !projectId) return { chunks: [], contextText: "" };

  const queryEmbedding = await embedQuery(q);

  // Load candidate chunks for this project only (embedding selected explicitly).
  // Cap candidates for memory safety; Atlas Vector Search can replace this later.
  const candidateLimit = Math.min(
    Number(process.env.VANI_RAG_CANDIDATE_LIMIT) || 400,
    2000
  );

  const candidates = await KnowledgeChunk.find({ project: projectId })
    .select("+embedding content fileName chunkIndex tokenEstimate file")
    .sort({ createdAt: -1 })
    .limit(candidateLimit)
    .lean();

  if (!candidates.length) return { chunks: [], contextText: "" };

  const scored = candidates
    .map((c) => ({
      ...c,
      score: cosineSimilarity(queryEmbedding, c.embedding || []),
    }))
    .filter((c) => c.score > 0.15)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  let used = 0;
  const selected = [];
  for (const chunk of scored) {
    const len = chunk.content.length + 80;
    if (used + len > maxChars && selected.length) break;
    selected.push(chunk);
    used += len;
  }

  const contextText = selected
    .map(
      (c, i) =>
        `[KB ${i + 1} | ${c.fileName} | score=${c.score.toFixed(3)}]\n${c.content}`
    )
    .join("\n\n");

  return {
    chunks: selected.map(({ embedding, ...rest }) => rest),
    contextText,
  };
}

export async function deleteFileKnowledge(fileId, projectId) {
  await KnowledgeChunk.deleteMany({ file: fileId });
  await ProjectFile.findByIdAndDelete(fileId);
  await refreshProjectStats(projectId);
}

export async function deleteProjectKnowledge(projectId) {
  await Promise.all([
    KnowledgeChunk.deleteMany({ project: projectId }),
    ProjectFile.deleteMany({ project: projectId }),
  ]);
}
