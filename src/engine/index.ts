/** Stage 2 public surface. Everything here is pure and framework-free. */
export { computeReadiness, validateRubricAnswers } from './readiness';
export { resolveWeights } from './weights';
export {
  normalizeDimension, computeArithmetic, computeGeometric, computeContribution, computeDispersion,
  computeBottleneck, computeSensitivity, computeCrossProfile,
} from './scores';
export { evaluateGates, blockedCategories, type GovernanceFacts } from './gateEvaluation';
export { runConsistencyChecks } from './consistency';
export { assignBand, assignCompensationBand } from './banding';
export { fixPlanAnswers, isFixPlanCandidate, type FixPlanMoves } from './fixPlan';
export { improvementPath, type ImprovementPath, type ImprovementStep } from './improvementPath';
export {
  assessMaturity, dimensionMaturity, dimensionAssessment, isTopAnswer, levelByPoints, maturityLabel, maturityPattern, meetsQuestionMinimum,
  patternDescription, patternLabel, questionMinimum, IMPROVEMENT_TARGET_LEVEL, MATURITY_BASIS, MATURITY_LEVELS,
  type AnswerNote, type CappingQuestion, type DimensionAssessment, type DimensionMaturity, type MaturityAssessment,
  type MaturityLevel, type MaturityLevelDefinition, type MaturityPattern, type MaturityPatternKind,
} from './maturity';
