---
category: Java Core
question: What is the difference between `==` and `.equals()` in Java?
---

## Short answer

- `==` compares **references** (object identity) for objects, and primitive **values** for primitives.
- `.equals()` compares **logical equality** as defined by the class (default `Object.equals` falls back to `==`).

## Details

```java
String a = new String("java");
String b = new String("java");

a == b          // false — different objects on the heap
a.equals(b)     // true  — String overrides equals to compare content
```

Rules of thumb:

1. Use `==` only for primitives (`int`, `char`, `boolean`, …) or when you intentionally want reference identity (e.g. comparing `enum` constants, which are singletons).
2. Always override `equals()` together with `hashCode()`.
3. Two objects that are `equals()` **must** have the same `hashCode()`; the reverse is not required.

## Contract of `equals` (from the Javadoc)

- Reflexive: `x.equals(x) == true`
- Symmetric: `x.equals(y) == y.equals(x)`
- Transitive: if `x.equals(y)` and `y.equals(z)` then `x.equals(z)`
- Consistent: repeated calls return the same result while fields are unchanged
- `x.equals(null)` returns `false`

## Common pitfalls

- `Integer` caching: `Integer` values in `[-128, 127]` are cached, so `==` may return `true` for them but `false` outside that range.
- Comparing boxed types with `==` (`Integer == Integer`) almost never does what you want.
---

category: Java Core
question: How do `HashMap`, `LinkedHashMap`, and `TreeMap` differ?
---

| Aspect | HashMap | LinkedHashMap | TreeMap |
|---|---|---|---|
| Ordering | none (hash order) | insertion (or access) order | sorted (natural or comparator) |
| Null keys | 1 allowed | 1 allowed | not allowed |
| Complexity | O(1) avg | O(1) avg | O(log n) |
| Underlying structure | array of buckets + linked lists / red-black trees | HashMap + doubly-linked list | red-black tree |

## Key points

- **HashMap** — fastest for general lookups; iteration order is unspecified and can change after resize.
- **LinkedHashMap** — maintains a doubly-linked list; either insertion order (default) or access order (constructor flag `accessOrder=true`, used to build LRU caches).
- **TreeMap** — implements `NavigableMap`; keys are always sorted; useful for range queries (`subMap`, `headMap`, `tailMap`) and `ceiling/floor` lookups.

## Gotchas

- HashMap buckets switch from a linked list to a red-black tree when a bucket exceeds `TREEIFY_THRESHOLD` (8), to defend against worst-case O(n) caused by hash collisions.
- All three are **not thread-safe**; use `ConcurrentHashMap` or synchronize externally.
- Keys must be effectively immutable or at least have stable `hashCode()`/`equals()` while used in the map.
---

category: Concurrency
question: What is the difference between `synchronized` and `ReentrantLock`?
---

## `synchronized`

- Language-level intrinsic lock (monitor).
- Automatically released (even on exception) — no manual `unlock()`.
- Reentrant (same thread can reacquire).
- No `tryLock()`, no timed acquisition, no interruptible lock acquisition.
- No fairness guarantee.
- Only one `Condition` (via `wait`/`notify`/`notifyAll`).

## `ReentrantLock`

- `java.util.concurrent.locks` API.
- Must call `lock()`/`unlock()`, ideally with `try/finally`:
  ```java
  lock.lock();
  try {
      // critical section
  } finally {
      lock.unlock();
  }
  ```
- Supports `tryLock()`, `tryLock(timeout, unit)`, and `lockInterruptibly()`.
- Can create multiple independent `Condition` objects via `newCondition()`.
- Optional fairness (`new ReentrantLock(true)`).

## When to choose which

- Default to `synchronized` for simplicity — it's correct and readable.
- Prefer `ReentrantLock` when you need advanced features: timed/interruptible locking, multiple condition queues, or fairness.
- Both are reentrant; `ReentrantLock` is more flexible but easier to misuse (forgotten `unlock()`).
---

category: Concurrency
question: Explain the Java Memory Model and the happens-before relationship.
---

## The problem

Modern CPUs and JVMs reorder instructions and cache variables, so without synchronization there is **no guarantee** that a value written by one thread is visible to another thread.

```java
// Thread A              // Thread B
x = 1;                   if (ready) {
ready = true;                print(x); // may print 0 without synchronization
```

The Java Memory Model (JMM, JSR-133) defines **when** a write becomes visible to another thread via the *happens-before* relation.

## The happens-before rules

If action **A happens-before B**, then B observes the effects of A. Key rules:

1. **Program order** — within a single thread, each statement happens-before the next.
2. **Monitor lock** — an `unlock` of a monitor happens-before every subsequent `lock` of that same monitor.
3. **Volatile** — a write to a `volatile` field happens-before every subsequent read of that field.
4. **Thread start/join** — `Thread.start()` happens-before any action in the started thread; the termination of a thread happens-before `join()` returns.
5. **Transitivity** — if A hb B and B hb C, then A hb C.

## Why `volatile` matters

`volatile` guarantees:

- **Visibility** — reads always see the latest write.
- **No reordering** — a write to a volatile establishes a memory barrier.

It does **not** guarantee atomicity of compound actions like `i++` (read-modify-write); use `AtomicInteger` or locks for that.

## Practical takeaways

- Never rely on "it works on my machine" for multi-threaded visibility.
- Use `volatile` for flags, `synchronized`/locks for critical sections, `final` for safe publication of immutable state.
- Safe publication patterns: initialize objects before storing in a `volatile` reference, or use `ConcurrentHashMap`/`CopyOnWriteArrayList`.
---

category: JVM & Memory
question: What garbage collectors are available in the JVM and when should each be used?
---

## The collectors

| Collector | Type | Pauses | Target |
|---|---|---|---|
| Serial GC | stop-the-world | long | single-thread, small heaps, client apps |
| Parallel GC | stop-the-world | long | throughput; batch processing |
| G1 | mostly concurrent | moderate | balanced latency/throughput; default since Java 9 |
| ZGC | concurrent | sub-millisecond | very large heaps (multi-TB), low latency |
| Shenandoah | concurrent | sub-millisecond | low latency, large heaps |

## Selection guidance

- **Serial** (`-XX:+UseSerialGC`) — single CPU, heaps up to ~100 MB.
- **Parallel** (`-XX:+UseParallelGC`) — maximizing throughput, pauses acceptable (e.g. batch jobs).
- **G1** (`-XX:+UseG1GC`) — general-purpose default; targets predictable pause times via `-XX:MaxGCPauseMillis` and heap region-based collection.
- **ZGC** (`-XX:+UseZGC`) — very low pause (< 1 ms) on huge heaps, since Java 15+ production-ready.
- **Shenandoah** (`-XX:+UseShenandoahGC`) — similar goals to ZGC (originally from Red Hat).

## Key concepts

- **Stop-the-world (STW)** — all app threads pause during collection.
- **Generational hypothesis** — most objects die young; hence separate young/old generations in Serial/Parallel/G1.
- **ZGC/Shenandoah** — use colored pointers / load barriers to do compaction concurrently.
- Tuning knobs: `-Xms`/`-Xmx` (heap size), `-XX:NewRatio`, `-XX:SurvivorRatio`, `-XX:MaxGCPauseMillis`.

## Practical rules

- Always measure with real workloads (`-Xlog:gc` or a profiler) before tuning.
- A larger heap reduces frequency but not necessarily length of pauses.
- In containers, size the heap and consider `-XX:+UseContainerSupport` (enabled by default).
---

category: Spring
question: What is the difference between `@Component`, `@Service`, `@Repository`, and `@Controller`?
---

## They are all stereotypes that register a bean

All four are annotated with `@Component` (meta-annotations), so component scanning picks them up identically. The differences are **semantic** and enable framework behavior.

| Annotation | Purpose | Extra behavior |
|---|---|---|
| `@Component` | generic Spring-managed bean | none |
| `@Service` | service/business layer | none (documentation only) |
| `@Repository` | persistence/DAO layer | exception translation |
| `@Controller` | web/API layer (Spring MVC) | request mapping, view resolution |

## Notable specifics

- `@Repository` — Spring wraps persistence exceptions (e.g. `SQLException`, JPA provider exceptions) into `DataAccessException` via `PersistenceExceptionTranslationPostProcessor`, giving a consistent, technology-agnostic exception hierarchy.
- `@Controller` — enables MVC features (`@RequestMapping`, `@GetMapping`, …). For REST APIs returning a response body directly, use `@RestController` (= `@Controller` + `@ResponseBody`).
- Using the semantically correct annotation improves readability and enables pointcuts/AOP targeting (e.g. `@Pointcut("within(@org.springframework.stereotype.Repository *)")`).

## Summary

They differ only in intent and framework hooks, not in how the bean is created. Choose the one that matches the layer.
---

category: Spring
question: What are the Spring bean scopes and how do they differ?
---

| Scope | Description |
|---|---|
| `singleton` (default) | one shared instance per Spring container |
| `prototype` | a new instance every time it is requested |
| `request` | one instance per HTTP request (web) |
| `session` | one instance per HTTP session (web) |
| `application` | one instance per `ServletContext` (web) |
| `websocket` | one instance per WebSocket session |

## Key details

- **Singleton** — created eagerly (unless lazy) and cached; **thread-safety is your responsibility** — do not keep mutable state in singleton beans.
- **Prototype** — Spring instantiates a new bean on every injection/`getBean()` call. Important gotcha: Spring does **not** manage the full lifecycle of prototype beans (it won't call `@PreDestroy` on them).
- **Prototype inside singleton** — injecting a prototype-scoped bean into a singleton does *not* give you a new instance per use. Solutions: `@Lookup`, `ObjectFactory`, or scoped proxies (`proxyMode = ScopedProxyMode.TARGET_CLASS`).
- Web scopes (`request`, `session`, …) require the Spring Web context and usually a scoped proxy for injection into singletons.

## When to use

- `singleton` — stateless services, repositories, controllers (the vast majority).
- `prototype` — stateful, per-use objects.
- `request`/`session` — request-scoped data, user-session state.
---

category: System Design
question: What is the CAP theorem and what does it imply for distributed systems?
---

## The theorem

A distributed data store can guarantee at most **two** of the following three properties simultaneously:

- **Consistency (C)** — every read returns the most recent write (or an error).
- **Availability (A)** — every request receives a (non-error) response, even if it's not the latest data.
- **Partition tolerance (P)** — the system continues to operate despite network partitions (nodes can't communicate).

## The key insight

Partitions **will** happen in a real network, so P is effectively non-negotiable. In the presence of a partition you must choose:

- **CP** — sacrifice availability; return errors or wait rather than serve stale data.
  - Examples: HBase, MongoDB (in certain configs), ZooKeeper, etcd, most traditional relational clusters.
- **AP** — sacrifice consistency; keep serving possibly stale data.
  - Examples: Cassandra, DynamoDB (tunable), CouchDB.

## Common misconceptions

- CAP is not "pick 2 of 3 forever" — it's about behavior **during a partition**; a system can be consistent and available when the network is healthy.
- Consistency here means **linearizability** (strong consistency), not eventual consistency.
- Modern systems expose tunable knobs: DynamoDB/Cassandra let you choose consistency level per read/write.

## Practical takeaways

- Decide the trade-off per use case: banking ledgers favor CP; social feeds favor AP.
- Use **eventual consistency** with conflict resolution (LWW, CRDTs, version vectors) when availability matters more.
- State the trade-off explicitly in interviews instead of answering "we want all three".
---

category: System Design
question: Explain the difference between vertical and horizontal scaling.
---

| | Vertical (scale up) | Horizontal (scale out) |
|---|---|---|
| What | add resources (CPU/RAM/disk) to one machine | add more machines/nodes |
| Complexity | low (no code changes) | high (load balancing, data sharding, consistency) |
| Cost | expensive, diminishing returns | linear-ish, commodity hardware |
| Limit | hard ceiling (single machine max) | practically unlimited |
| Failure | single point of failure | fault tolerant, redundant |

## Details

**Vertical scaling** — upgrading a single server. Simple, but hits hardware limits, is expensive, and introduces a single point of failure. Often the right first step for small apps.

**Horizontal scaling** — distributing load across many machines behind a load balancer. Requires the application to be **stateless** (or to externalize session/state to Redis/DB), plus strategies for:

- **Load balancing** — round-robin, least connections, consistent hashing.
- **Data partitioning/sharding** — how to split data across nodes (range, hash, geo).
- **Replication** — master-slave for reads, multi-master for writes.

## Trade-offs to mention

- Scaling a **stateless** service horizontally is easy; state is the hard part.
- Sharding introduces cross-shard joins, rebalancing, and consistency challenges.
- Microservices + containers (Kubernetes) make horizontal scaling the default for web workloads.

## Interview tip

Say: "Start vertical for simplicity, move to horizontal when you hit a ceiling or need high availability — and design for statelessness from day one to make that migration cheap."
