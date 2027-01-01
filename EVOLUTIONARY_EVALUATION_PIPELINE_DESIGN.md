# Evolutionary Evaluation Pipeline - Design Document

## Overview

The evolutionary evaluation pipeline transforms RimeForge from measuring **activity** to measuring **achievement**. Instead of counting tool calls or trusting successful command execution, the pipeline evaluates whether the actual objective was fulfilled.

## Core Philosophy

**Current Problem:** "RimeForge sometimes measures activity instead of achievement."

**Desired Solution:** "Evaluate completion independently" and "Measure actual project progress."

## Pipeline Architecture

```
Task Definition
    ↓
PHASE 1: Objective Extraction
    - Parse task into measurable requirements
    - Identify success criteria
    - Extract constraints and boundaries
    ↓
PHASE 2: Baseline Capture
    - Snapshot current state
    - Record initial metrics
    - Establish control baseline
    ↓
PHASE 3: Execution Monitoring
    - Track actual changes (not just tool calls)
    - Measure progress toward objectives
    - Detect stagnation or regression
    ↓
PHASE 4: Outcome Verification
    - Test whether objective was achieved
    - Validate success criteria independently
    - Check for unintended side effects
    ↓
## Component Design

### 1. Objective Extractor

**Purpose:** Parse task definitions into measurable, testable requirements.

```typescript
interface ExtractedObjective {
  id: string;
  description: string;
  successCriteria: SuccessCriterion[];
  constraints: Constraint[];
  measurable: boolean;
}

interface SuccessCriterion {
  id: string;
  type: "functional" | "performance" | "quality" | "constraint";
  description: string;
  verification: VerificationMethod;
  weight: number;
}

interface VerificationMethod {
  type: "test" | "command" | "file_check" | "metric" | "manual";
  command?: string;
  file?: string;
  pattern?: string;
  threshold?: number;
}

interface Constraint {
  id: string;
  description: string;
  enforceable: boolean;
  check: () => boolean;
}
```

**Implementation:**
- Parse natural language task descriptions
- Extract measurable requirements
- Identify implicit success criteria
- Flag ambiguous objectives for clarification

### 2. Baseline Capture

**Purpose:** Snapshot the current state before execution to measure actual changes.

```typescript
interface BaselineSnapshot {
  timestamp: number;
  taskId: string;
  fileState: Map<string, FileHash>;
  gitState: GitSnapshot;
  metrics: PerformanceMetrics;
  testState: TestSnapshot;
### 3. Execution Monitor

**Purpose:** Track actual progress toward objectives, not just tool activity.

```typescript
interface ProgressMetric {
  objectiveId: string;
  timestamp: number;
  progress: number; // 0.0 to 1.0
  evidence: Evidence[];
  stagnationDetected: boolean;
}

interface Evidence {
  type: "file_change" | "test_result" | "command_output" | "metric";
  description: string;
  value: unknown;
  relevance: number; // 0.0 to 1.0
}
```

**Implementation:**
- Monitor file changes and categorize by relevance
- Track test results as progress indicators
- Measure performance improvements
- Detect stagnation (no progress for N iterations)
- Identify regression (progress moving backward)

### 4. Outcome Verifier

**Purpose:** Independently verify whether the objective was achieved.

```typescript
interface VerificationResult {
  objectiveId: string;
  achieved: boolean;
  confidence: number; // 0.0 to 1.0
  evidence: VerificationEvidence[];
  sideEffects: SideEffect[];
}

interface VerificationEvidence {
  criterionId: string;
  method: VerificationMethod;
  passed: boolean;
  actual: unknown;
  expected: unknown;
}

interface SideEffect {
  type: "positive" | "negative" | "neutral";
  description: string;
  affectedFiles: string[];
  severity: number;
}
```

**Implementation:**
- Run verification methods for each success criterion
- Collect evidence from multiple sources
- Check for unintended side effects
- Calculate confidence based on evidence quality
- Don't trust the model's self-assessment

### 5. Fitness Evaluator

**Purpose:** Score achievement vs. activity to identify efficient solutions.

```typescript
interface FitnessScore {
  objectiveAchievement: number; // 0.0 to 1.0
  efficiency: number; // achievement / activity
  resourceUsage: ResourceUsage;
## Integration Points

### With Loop Detection

```typescript
// Current: Measures tool activity
// Evolutionary: Measures progress toward objective

interface EvolutionaryLoopDetection {
  detectStagnation(
    objectiveId: string,
    progressHistory: ProgressMetric[]
  ): boolean;
  
  diagnoseCause(
    toolError: ToolError,
    context: ExecutionContext
  ): ErrorDiagnosis;
}

interface ErrorDiagnosis {
  rootCause: string;
  category: "transient" | "systematic" | "approach_error" | "objective_mismatch";
  recommendedMutation: Mutation;
}
```

### With Acceptance Verification

```typescript
// Current: Accepts any passing test as proof
// Evolutionary: Verifies specific objective was achieved

interface EvolutionaryVerification {
  verifyObjective(
    objective: ExtractedObjective,
    baseline: BaselineSnapshot,
    currentState: BaselineSnapshot
  ): VerificationResult;
  
  checkRequirementMapping(
    requirements: Requirement[],
    tests: TestResult[]
  ): RequirementTestMapping;
}

interface RequirementTestMapping {
## Implementation Plan

### Phase 1: Core Infrastructure (Week 1-2)

1. **Objective Extractor**
   - Parse task descriptions
   - Extract success criteria
   - Identify constraints

2. **Baseline Capture**
   - File state snapshots
   - Git state capture
   - Test baseline

3. **Basic Progress Tracking**
   - File change monitoring
   - Test result tracking
   - Simple progress metrics

### Phase 2: Verification Engine (Week 3-4)

1. **Outcome Verifier**
   - Run verification methods
   - Collect evidence
   - Calculate confidence

2. **Requirement Mapping**
   - Map requirements to tests
   - Identify coverage gaps
   - Flag unverified requirements

3. **Side Effect Detection**
   - Monitor for unintended changes
   - Assess severity
   - Report side effects

### Phase 3: Fitness Evaluation (Week 5-6)

1. **Fitness Scorer**
   - Calculate achievement score
   - Measure efficiency
   - Track resource usage

2. **Quality Assessment**
   - Code quality metrics
   - Test coverage
   - Performance benchmarks

3. **Comparative Analysis**
   - Compare against baseline
## Testing Strategy

### Unit Tests
- Objective extraction accuracy
- Baseline capture completeness
- Progress tracking correctness
- Verification method execution
- Fitness score calculation

### Integration Tests
- End-to-end pipeline execution
- Loop detection integration
- Acceptance verification integration
- Go agent completion verification

### Regression Tests
- Compare activity-based vs. achievement-based metrics
- Verify no false positives in verification
- Test edge cases (ambiguous objectives, missing criteria)

### Evolutionary Tests
- Measure whether lessons improve future performance
- Test mutation effectiveness
- Track fitness score improvements over time

## Metrics for Success

### Quantitative Metrics
- **Objective Achievement Rate:** % of tasks where objective was verifiably achieved
- **Verification Accuracy:** % of verifications that match human assessment
- **Efficiency Improvement:** Achievement per tool call over time
- **Lesson Effectiveness:** % of stored lessons that improve future performance

### Qualitative Metrics
- **Confidence in Completion:** Reduced false positives
- **Error Recovery Quality:** Better diagnosis and mutation
- **Progress Visibility:** Clear tracking toward objectives
- **Evolutionary Improvement:** Measurable fitness score improvements

## Risks and Mitigations
## Next Steps

1. **Prototype Objective Extractor**
   - Implement basic parsing
   - Test with sample tasks
   - Measure extraction accuracy

2. **Implement Baseline Capture**
   - File state snapshots
   - Git state capture
   - Test baseline

3. **Build Basic Progress Tracker**
   - File change monitoring
   - Simple progress metrics
   - Test integration

4. **Create Verification Engine**
   - Basic verification methods
   - Evidence collection
   - Test with sample objectives

5. **Integrate with Existing System**
   - Loop detection integration
   - Acceptance verification integration
   - Test end-to-end

---

**Status:** Design Complete  
**Priority:** P0 (Addresses core genetic evaluation audit findings)  
**Estimated Effort:** 10 weeks for full implementation  
**First Milestone:** 2 weeks for core infrastructure prototype

### Risk 1: Over-Engineering
**Risk:** Pipeline becomes too complex and slows down execution.

**Mitigation:**
- Start with minimal viable pipeline
- Measure overhead and optimize
- Make components optional
- Allow lightweight mode for simple tasks

### Risk 2: Objective Extraction Errors
**Risk:** Incorrect extraction leads to wrong verification.

**Mitigation:**
- Flag ambiguous objectives for clarification
- Allow manual override
- Learn from corrections
- Test with diverse task types

### Risk 3: Verification False Positives
**Risk:** Verification accepts incomplete work.

**Mitigation:**
- Multiple verification methods
- Confidence thresholds
- Evidence quality assessment
- Human review for low confidence

### Risk 4: Performance Overhead
**Risk:** Pipeline slows down execution significantly.

**Mitigation:**
- Incremental verification
- Caching where possible
- Async execution where safe
- Performance budgets per component
   - Identify improvements
   - Detect regressions

### Phase 4: Evolutionary Feedback (Week 7-8)

1. **Lesson Extraction**
   - Identify successful patterns
   - Extract insights from failures
   - Assess applicability

2. **Mutation Generation**
   - Generate strategy mutations
   - Suggest approach changes
   - Propose tool selections

3. **Permanent Memory Integration**
   - Store tested lessons
   - Track lesson effectiveness
   - Prune ineffective lessons

### Phase 5: Integration (Week 9-10)

1. **Loop Detection Integration**
   - Replace activity-based detection
   - Add progress-based stagnation detection
   - Integrate error diagnosis

2. **Acceptance Verification Integration**
   - Replace generic test acceptance
   - Add objective-specific verification
   - Integrate requirement mapping

3. **Go Agent Integration**
   - Add independent completion verification
   - Integrate with objective extraction
   - Test across platforms
  requirementId: string;
  relevantTests: string[];
  coverage: number;
  gaps: string[];
}
```

### With Go Agent Completion

```typescript
// Current: Declares completion when model stops requesting tools
// Evolutionary: Independently verifies objective achieved

interface EvolutionaryCompletion {
  evaluateCompletion(
    objective: ExtractedObjective,
    executionHistory: ExecutionRecord
  ): CompletionEvaluation;
}

interface CompletionEvaluation {
  complete: boolean;
  confidence: number;
  missingRequirements: string[];
  evidenceQuality: number;
}
```
  quality: number; // 0.0 to 1.0
  overall: number; // weighted combination
}

interface ResourceUsage {
  toolCalls: number;
  tokensUsed: number;
  timeElapsed: number;
  filesModified: number;
}
```

**Implementation:**
- Calculate objective achievement (0-1 scale)
- Measure efficiency (achievement per tool call)
- Track resource usage
- Evaluate code quality
- Generate overall fitness score

### 6. Selection & Mutation

**Purpose:** Evolve better strategies by selecting successful patterns and mutating failing ones.

```typescript
interface EvolutionaryFeedback {
  strategyId: string;
  fitness: number;
  success: boolean;
  lessons: Lesson[];
  mutations: Mutation[];
}

interface Lesson {
  id: string;
  context: string;
  insight: string;
  applicability: number; // 0.0 to 1.0
  permanent: boolean;
}

interface Mutation {
  type: "strategy" | "approach" | "tool_selection" | "error_handling";
  description: string;
  rationale: string;
}
```

**Implementation:**
- Identify successful strategies (high fitness)
- Extract lessons from failures
- Generate mutations for improvement
- Update permanent memory with tested lessons
- Test whether lessons improve future performance
}

interface GitSnapshot {
  branch: string;
  commitHash: string;
  uncommittedChanges: number;
  stagedFiles: string[];
}

interface TestSnapshot {
  totalTests: number;
  passingTests: number;
  failingTests: number;
  coverage: number;
}
```

**Implementation:**
- Capture file hashes for all modified files
- Record git state
- Run baseline tests
- Measure performance metrics
- Store snapshot for later comparison
PHASE 5: Fitness Evaluation
    - Score achievement vs. activity
    - Calculate efficiency metrics
    - Generate evolutionary feedback
    ↓
PHASE 6: Selection & Mutation
    - Select successful strategies
    - Mutate failing approaches
    - Update permanent memory with lessons
```