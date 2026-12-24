import { describe, expect, it } from 'vitest';
import {
  COLORS,
  CONCEPT_STATUSES,
  DIFFICULTIES,
  markdownToBlocks,
  NODE_SHAPES,
  normalizeText,
  PRIORITIES,
} from '@/domain';
import { parseRelations } from './content-types';
import { boardContents, catalog, imageContents, topicContents } from './load-content';

const conceptOwner = new Map<string, string>();
for (const [topic, concepts] of Object.entries(catalog.concepts)) {
  for (const key of Object.keys(concepts)) conceptOwner.set(key, topic);
}
const isolated = new Set(catalog.isolated);
const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
const oneOf = (values: readonly string[], value: unknown) => values.includes(value as string);

/** Redis is the complete demonstration topic, so it needs considerably more content. */
const minimums = (topic: string) =>
  topic === 'redis'
    ? { relations: 190, crossTopic: 45, questions: 90, docs: 22, fundamentals: 12 }
    : { relations: 90, crossTopic: 25, questions: 37, docs: 6, fundamentals: 5 };

function findProblems(topic: string): string[] {
  const content = topicContents[topic];
  if (!content) return [`content/topics/${topic}.yaml is missing`];
  const problems: string[] = [];
  const minimum = minimums(topic);
  const owned = Object.keys(catalog.concepts[topic] ?? {});

  for (const key of owned) {
    const concept = content.concepts?.[key];
    if (!concept) {
      problems.push(`concept ${key} has no entry`);
      continue;
    }
    const length = concept.description?.length ?? 0;
    if (length < 40 || length > 240)
      problems.push(`${key}: description has ${length} characters (40-240)`);
    if (concept.status && !oneOf(CONCEPT_STATUSES, concept.status))
      problems.push(`${key}: bad status`);
    if (concept.priority && !oneOf(PRIORITIES, concept.priority))
      problems.push(`${key}: bad priority`);
    for (const link of concept.links ?? []) {
      if (!link.title || !/^https:\/\//.test(link.url)) problems.push(`${key}: bad link`);
    }
    if (concept.doc !== undefined) {
      const words = wordCount(concept.doc);
      if (words < 120) problems.push(`${key}: doc has only ${words} words (120+)`);
      const blocks = markdownToBlocks(concept.doc);
      if (blocks.length < 5) problems.push(`${key}: doc parses into only ${blocks.length} blocks`);
      if (blocks[0]?.type === 'heading' && blocks[0].props.level === 1) {
        problems.push(`${key}: doc must not start with an H1; the title is shown separately`);
      }
      for (const [, name = ''] of concept.doc.matchAll(/\(asset:([\w-]+)\)/g)) {
        if (!imageContents[name])
          problems.push(`${key}: image content/images/${name}.svg is missing`);
      }
    }
  }
  for (const key of Object.keys(content.concepts ?? {})) {
    if (!owned.includes(key))
      problems.push(`concept ${key} is not listed under ${topic} in the catalog`);
  }

  const docs = Object.values(content.concepts ?? {}).filter((concept) => concept.doc).length;
  if (docs < minimum.docs) problems.push(`${docs} docs (${minimum.docs}+)`);
  if ((content.fundamentals?.length ?? 0) < minimum.fundamentals) {
    problems.push(`${content.fundamentals?.length ?? 0} fundamentals (${minimum.fundamentals}+)`);
  }
  for (const key of content.fundamentals ?? []) {
    if (!content.concepts?.[key]?.doc) problems.push(`fundamental ${key} needs a doc`);
  }

  const { relations, errors } = parseRelations(content.relations ?? '');
  problems.push(...errors);
  const seen = new Set<string>();
  let crossTopic = 0;
  for (const { source, type, target } of relations) {
    const line = `${source} > ${type} > ${target}`;
    if (seen.has(line) || seen.has(`${target} > ${type} > ${source}`))
      problems.push(`duplicate: ${line}`);
    seen.add(line);
    if (source === target) problems.push(`self relation: ${line}`);
    if (!catalog.relationshipTypes[type]) problems.push(`unknown type: ${line}`);
    for (const key of [source, target]) {
      if (!conceptOwner.has(key)) problems.push(`unknown concept "${key}": ${line}`);
      if (isolated.has(key)) problems.push(`"${key}" must stay isolated: ${line}`);
    }
    if (conceptOwner.get(source) !== topic && conceptOwner.get(target) !== topic) {
      problems.push(`neither side belongs to ${topic}: ${line}`);
    }
    if (conceptOwner.get(source) !== conceptOwner.get(target)) crossTopic++;
  }
  if (relations.length < minimum.relations)
    problems.push(`${relations.length} relations (${minimum.relations}+)`);
  if (crossTopic < minimum.crossTopic)
    problems.push(`${crossTopic} cross-topic relations (${minimum.crossTopic}+)`);

  const questions = content.questions ?? [];
  if (questions.length < minimum.questions)
    problems.push(`${questions.length} questions (${minimum.questions}+)`);
  const unanswered = questions.filter((question) => !question.answer).length;
  if (unanswered < 1 || unanswered > questions.length * 0.12) {
    problems.push(`${unanswered} questions without an answer (at least 1, at most 12%)`);
  }
  for (const question of questions) {
    const name = `"${question.q?.slice(0, 50)}"`;
    if (!question.q || question.q.length < 15) problems.push(`question too short: ${name}`);
    if (!oneOf(DIFFICULTIES, question.difficulty)) problems.push(`${name}: bad difficulty`);
    if (question.priority && !oneOf(PRIORITIES, question.priority))
      problems.push(`${name}: bad priority`);
    if (!question.concepts?.length || question.concepts.length > 5)
      problems.push(`${name}: needs 1-5 concepts`);
    for (const key of question.concepts ?? []) {
      if (!conceptOwner.has(key)) problems.push(`${name}: unknown concept "${key}"`);
    }
    for (const key of question.topics ?? []) {
      if (!catalog.topics[key]) problems.push(`${name}: unknown topic "${key}"`);
    }
    if (question.answer && wordCount(question.answer) < 25)
      problems.push(`${name}: answer is under 25 words`);
  }
  return problems;
}

describe('demo content', () => {
  it.each(Object.keys(catalog.topics))('topic %s is complete and consistent', (topic) => {
    expect(findProblems(topic)).toEqual([]);
  });

  it('questions are unique across topics', () => {
    const titles = Object.values(topicContents)
      .flatMap((content) => content.questions ?? [])
      .map((question) => normalizeText(question.q));
    expect(titles.filter((title, index) => titles.indexOf(title) !== index)).toEqual([]);
  });

  it('boards are valid', () => {
    const problems: string[] = [];
    if (boardContents.length !== 20) problems.push(`${boardContents.length} boards (exactly 20)`);
    for (const board of boardContents) {
      const keys = board.groups.flatMap((group) => group.concepts);
      if (keys.length < 20 || keys.length > 100)
        problems.push(`${board.key}: ${keys.length} nodes (20-100)`);
      if (new Set(keys).size !== keys.length)
        problems.push(`${board.key}: a concept is listed twice`);
      for (const key of keys)
        if (!conceptOwner.has(key)) problems.push(`${board.key}: unknown "${key}"`);
      for (const key of board.topics)
        if (!catalog.topics[key]) problems.push(`${board.key}: unknown topic`);
      for (const { color, shape } of board.groups) {
        if (color && !oneOf(COLORS, color)) problems.push(`${board.key}: bad color ${color}`);
        if (shape && !oneOf(NODE_SHAPES, shape)) problems.push(`${board.key}: bad shape ${shape}`);
      }
    }
    expect(problems).toEqual([]);
  });
});
