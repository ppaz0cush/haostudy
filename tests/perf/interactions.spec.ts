import { measureInteractions } from './interactions';

/** With the demo content, which is about as much as is expected. The limits are the targets of the product. */
measureInteractions({
  board: 'interview-big-picture',
  boardName: 'Interview Big Picture',
  nodes: 100,
  questions: 1000,
  script: 4,
});
