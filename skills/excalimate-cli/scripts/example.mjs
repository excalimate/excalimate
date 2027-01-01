import { TONES, arrow, backdrop, node, text } from './lib.mjs';

const title = text('title', 'Request flow', 960, 200, { size: 56 });
const client = node('client', {
  x: 260,
  y: 440,
  w: 340,
  h: 200,
  title: 'Client',
  detail: 'sends request',
  tone: TONES.blue,
});
const api = node('api', {
  x: 790,
  y: 440,
  w: 340,
  h: 200,
  title: 'API',
  detail: 'validates + routes',
  tone: TONES.purple,
});
const db = node('db', {
  x: 1320,
  y: 440,
  w: 340,
  h: 200,
  title: 'Database',
  detail: 'stores rows',
  tone: TONES.green,
});
const toApi = arrow('client-api', client, api);
const toDb = arrow('api-db', api, db);

export default {
  name: 'Request flow',
  elements: [
    backdrop(1920, 1080),
    title,
    ...client.elements,
    ...api.elements,
    ...db.elements,
    toApi,
    toDb,
  ],
  actions: [
    { type: 'fade', targetIds: ['title'] },
    { type: 'pop', targetIds: client.ids },
    { type: 'draw', targetIds: ['client-api'] },
    { type: 'pop', targetIds: api.ids },
    { type: 'draw', targetIds: ['api-db'] },
    { type: 'slide', targetIds: db.ids, parameters: { direction: 'up' } },
  ],
};
