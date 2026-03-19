import 'dotenv/config'

import {
  ensureOfficialKnowledgeSchema,
  isOfficialKnowledgeLayerEnabled,
  reindexOfficialKnowledge,
} from '../server/officialKnowledgeLayer.js'

async function run() {
  if (!isOfficialKnowledgeLayerEnabled()) {
    console.log('Official knowledge layer is disabled (DATABASE_URL/PG* not configured).')
    process.exit(0)
  }

  await ensureOfficialKnowledgeSchema()
  const result = await reindexOfficialKnowledge({
    forceRefresh: true,
    maxPages: Number(process.env.KNOWLEDGE_REINDEX_MAX_PAGES || 280),
  })
  console.log(JSON.stringify(result, null, 2))
}

run().catch((error) => {
  console.error('Failed to reindex official knowledge:', error)
  process.exit(1)
})

