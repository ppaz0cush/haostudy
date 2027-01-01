import { describe, expect, it } from 'vitest';
import { mermaidCodeIn } from './pasted';
import { repairMermaid } from './repair';

/**
 * Diagrams as ChatGPT writes them. Without the library no test can draw them, so here stands what comes out, and each of it was drawn with Mermaid 13 and at mermaid.live. Draw it there again
 * before you change a result: `mermaidAddress` makes the links.
 */
const WORKS: Readonly<Record<string, string>> = {
  'a sequence': `sequenceDiagram
    participant P as Security Team
    participant K as Kubernetes
    Note over P,K: Service 1 Private Key V1 is compromised
    P->>K: 1. Disable Service 1 credentials
    K-->>P: 2. Reload key registry
    P->>P: 3. Generate new key pair V2`,
  'a flowchart': `flowchart TD
    A[Start] --> B{Is it valid?}
    B -->|Yes| C[Save]
    B -->|No| D[Reject]`,
  'an at sign in a box': `flowchart TD
    A[@Transactional method] --> B[Proxy]`,
  'numbers in a box': `flowchart TD
    A["1. Read"] --> B["2. Write"]`,
  'a line break': `flowchart TD
    A[First line<br>second line] --> B[Done]`,
  'the word “end” in a message': `sequenceDiagram
    A->>B: start
    B-->>A: end`,
  'a participant with a space': `sequenceDiagram
    participant Auth Service
    Auth Service->>DB: read`,
  'a participant with a hyphen': `sequenceDiagram
    participant kube-api
    kube-api->>etcd: read`,
  'curly quotation marks around the words of a box': `flowchart TD
    A[“Start”] --> B[Done]`,
  'spaces that do not break': `flowchart TD
\u00a0\u00a0\u00a0\u00a0A[Start] --> B[Done]`,
  'the newer way to write shapes': `flowchart TD
    A@{ shape: cyl, label: "Database" } --> B[Done]`,
  architecture: `architecture-beta
    group api(cloud)[API]
    service db(database)[Database] in api
    service server(server)[Server] in api
    db:L -- R:server`,
  kanban: `kanban
  Todo
    [Write docs]`,
  'a packet': `packet-beta
  0-15: "Source Port"
  16-31: "Destination Port"`,
  'classes with generics': `classDiagram
    class Repo~T~ {
      +List~T~ findAll()
      +save(T entity) void
    }
    Repo <|-- UserRepo`,
  'an ER diagram': `erDiagram
    USER ||--o{ ORDER : places
    USER { string id PK
      string email UK "must be unique" }`,
  'a state with a description': `stateDiagram-v2
    [*] --> Pending
    Pending --> Running: scheduled (node found)
    Running --> [*]`,
  'a group with a space': `flowchart LR
    subgraph Control Plane
      A[API] --> B[etcd]
    end
    C[User] --> A`,
  'every shape, and brackets that are quoted already': `flowchart LR
    A([Start]) --> B((Hub)) --> C{{Prepare}} --> D[[Sub]] --> E[(Store)] --> F[/In/] --> G[\\Out\\]
    G -. maybe (x) .-> H["say #quot;hi#quot; (now)"]:::hot
    classDef hot fill:#f00,color:#fff
    click A "https://example.com/a(b)"`,
  'a very long line without words, without freezing': `sequenceDiagram\n${' '.repeat(5000)}\n    A->>B: hi`,
  'a kind that nobody here knows': 'somethingNew\n    A[x (y)] —> end',
};

/** Before, and after. */
const DOES_NOT: Readonly<Record<string, readonly [string, string]>> = {
  'brackets in a box': [
    `flowchart TD
    A[Client] --> B[Load Balancer (Nginx)]
    B --> C[Service]`,
    `flowchart TD
    A[Client] --> B["Load Balancer (Nginx)"]
    B --> C[Service]`,
  ],
  'brackets on an arrow': [
    `flowchart LR
    A[Producer] -->|send(msg)| B[Broker]`,
    `flowchart LR
    A[Producer] -->|"send(msg)"| B[Broker]`,
  ],
  'quotation marks inside a box': [
    `flowchart TD
    A[User says "hello"] --> B[Done]`,
    `flowchart TD
    A["User says #quot;hello#quot;"] --> B[Done]`,
  ],
  'a slash at the start of a box': [
    `flowchart TD
    A[/api/users] --> B[Controller]`,
    `flowchart TD
    A["/api/users"] --> B[Controller]`,
  ],
  'braces in a box': [
    `flowchart TD
    A[GET /users/{id}] --> B[Controller]`,
    `flowchart TD
    A["GET /users/{id}"] --> B[Controller]`,
  ],
  'a box called “end”': [
    `flowchart TD
    start --> end`,
    `flowchart TD
    start --> End`,
  ],
  'a semicolon in a message': [
    `sequenceDiagram
    A->>B: BEGIN; UPDATE users
    B-->>A: ok`,
    `sequenceDiagram
    A->>B: BEGIN#59; UPDATE users
    B-->>A: ok`,
  ],
  'a hash in a message': [
    `sequenceDiagram
    A->>B: Issue #42 is open
    B-->>A: ok`,
    `sequenceDiagram
    A->>B: Issue #35;42 is open
    B-->>A: ok`,
  ],
  'an arrow with a long dash': [
    `flowchart TD
    A[Start] —> B[Done]`,
    `flowchart TD
    A[Start] --> B[Done]`,
  ],
  'brackets in a mindmap': [
    `mindmap
  root((Kafka))
    Broker (server)
    Topic`,
    `mindmap
  root((Kafka))
    Broker #40;server#41;
    Topic`,
  ],
  'a participant who stops twice': [
    `sequenceDiagram
    A->>+B: ask
    B-->>-A: answer
    B-->>-A: again`,
    `sequenceDiagram
    A->>+B: ask
    B-->>-A: answer
    B-->>A: again`,
  ],
  'a participant who stops in both branches': [
    `sequenceDiagram
    activate B
    alt good
      B-->>A: yes
      deactivate B
    else bad
      B-->>A: no
      deactivate B
    end`,
    `sequenceDiagram
    activate B
    alt good
      B-->>A: yes
      deactivate B
    else bad
      B-->>A: no

    end`,
  ],
  'several shapes, groups and comments': [
    `---
title: Key (rotation)
---
flowchart TD
    %% stays (as it is)
    subgraph Node (worker)
      A{Valid (not expired)?} -- Yes --> B[(Database (MySQL))] %% goes
    end
    C[Pod (1)] & D[a | b] --> B:::big`,
    `---
title: Key (rotation)
---
flowchart TD
    %% stays (as it is)
    subgraph "Node (worker)"
      A{"Valid (not expired)?"} -- Yes --> B[("Database (MySQL)")]
    end
    C["Pod (1)"] & D["a | b"] --> B:::big`,
  ],
  'states with a hyphen': [
    `stateDiagram-v2
    [*] --> in-progress
    in-progress --> done: 24-hour limit`,
    `stateDiagram-v2
    [*] --> in\u2011progress
    in\u2011progress --> done: 24-hour limit`,
  ],
  'several words between tables': [
    `erDiagram
    CUSTOMER ||--o{ ORDER : places many`,
    `erDiagram
    CUSTOMER ||--o{ ORDER : "places many"`,
  ],
  'curly quotation marks that are signs': [
    `pie title Pets
    “Dogs” : 386`,
    `pie title Pets
    "Dogs" : 386`,
  ],
};

describe('repairing a diagram', () => {
  it.each(Object.entries(WORKS))('leaves what works: %s', (_, code) => {
    expect(repairMermaid(code)).toBe(code);
  });

  it.each(Object.entries(DOES_NOT))('repairs %s, once', (_, [written, repaired]) => {
    expect(repairMermaid(written)).toBe(repaired);
    expect(repairMermaid(repaired)).toBe(repaired);
  });

  it.each([
    ['```mermaid\nflowchart TD\n    A[Start] --> B[Done]\n```'],
    ['<mermaid-embed src="x">\nflowchart TD\n    A[Start] --> B[Done]\n</mermaid-embed>'],
  ])('is given the code without what stands around it', (written) => {
    expect(mermaidCodeIn(written)).toBe('flowchart TD\n    A[Start] --> B[Done]');
  });
});
