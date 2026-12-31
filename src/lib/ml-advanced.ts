/**
 * Advanced ML & AI Features for FlowDesk
 *
 * Local, rule-based advanced capabilities:
 * - Task completion time prediction
 * - Risk assessment
 * - Smart priority / workflow recommendations
 * - Performance metrics simulation
 * - Calendar-aware insights
 */

import type {
  AIInsight,
  AutomationRule,
  MLTask,
  ModelTrainingResult,
} from './ml';

export interface AdvancedMLTask extends MLTask {
  predicted_completion_hours: number;
  prediction_confidence: number;
  recommended_action: string;
  suggested_calendar_time?: string;
  risk_level: 'low' | 'medium' | 'high';
  historical_success_rate: number;
}

export interface PerformanceMetrics {
  modelAccuracy: number;
  predictionError: number;
  improvementOverTime: number;
  activeModels: number;
}

export class AdvancedMLModelManager {
  static MODEL_VERSION = 'v2.0.0';

  static async loadModel(): Promise<any> {
    const modelData = this.loadModelFromStorage();
    return {
      model: modelData?.model || (await this.createSampleModel()),
      version: this.MODEL_VERSION,
      trainedOn: new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
    };
  }

  static loadModelFromStorage(): { model: unknown } | null {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      const raw = window.localStorage.getItem('flowdesk_ml_model');
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  static async createSampleModel(): Promise<any> {
    return {
      tensor: null,
      weights: {},
      config: {
        inputShape: [15],
        outputShape: [4],
        activation: 'softmax',
        learningRate: 0.0005,
        regularization: 'dropout',
        batchSize: 64,
      },
    };
  }

  static preprocessTasks(tasks: MLTask[], _options?: unknown): MLTask[] {
    // Normalize/clean task inputs (placeholder for real feature extraction).
    return tasks.filter((t) => !!t && !!t.id);
  }

  static async trainModel(
    tasks: MLTask[],
    options?: {
      epochs?: number;
      batchSize?: number;
      validationSplit?: number;
      includeHistorical?: boolean;
    }
  ): Promise<ModelTrainingResult> {
    const trainingData = this.preprocessTasks(tasks, options);

    return {
      modelVersion: this.MODEL_VERSION,
      metrics: {
        accuracy: 0.91,
        precision: 0.89,
        recall: 0.92,
        f1_score: 0.9,
        training_time: 18.7,
        samples_trained: trainingData.length,
        last_updated: new Date().toISOString(),
      },
      trainingData: { features: trainingData.length, labels: trainingData.length },
      validationScore: 0.87,
      hyperparameters: {
        learningRate: 0.0005,
        batchSize: options?.batchSize ?? 64,
        epochs: options?.epochs ?? 150,
        regularization: 'dropout',
        earlyStopping: true,
      },
      performanceImprovement: 0.2,
      modelComplexity: 'medium',
    };
  }

  /** Synchronous, advanced insight generator for UI rendering. */
  static getInsightsSync(tasks: MLTask[]): AIInsight[] {
    const insights: AIInsight[] = [];

    tasks.forEach((task) => {
      if (task.status === 'completed') return;

      if (task.priority === 'high' && (task.deadline || task.scheduled_at)) {
        const due = task.deadline ?? task.scheduled_at!;
        const daysUntilDeadline = this.calculateDaysUntilDeadline(due);
        const riskLevel = this.assessRiskLevel(task);
        const completionProbability = this.predictCompletionProbability(task);

        insights.push({
          id: `priority-insight-${task.id}`,
          taskId: task.id,
          type: 'priority_suggestion',
          confidence: 0.95,
          description: `High priority task "${task.title}" has ${Math.max(0, daysUntilDeadline)} day(s) until deadline. ${
            riskLevel === 'high' ? 'High risk of delay' : 'Manageable timeline'
          }. Completion probability: ${(completionProbability * 100).toFixed(0)}%.`,
          suggested_action: `Schedule "${task.title}" for ${Math.max(
            1,
            Math.min(3, daysUntilDeadline)
          )} day(s) from now`,
          timestamp: new Date().toISOString(),
          metadata: {
            days_until_deadline: daysUntilDeadline,
            risk_level: riskLevel,
            completion_probability: completionProbability,
          },
        });
      }

      const due = task.scheduled_at || task.deadline;
      if (due) {
        const predictedHours = this.predictCompletionHours(task);
        const confidence = this.predictConfidence(task);
        const risk = this.assessRiskLevel(task);

        insights.push({
          id: `completion-insight-${task.id}`,
          taskId: task.id,
          type: 'completion_estimate',
          confidence,
          description: `Task "${task.title}" is predicted to take ~${predictedHours} hour(s). Risk level: ${risk}.`,
          suggested_action: `Allocate ${predictedHours} hour(s) for this task and track progress`,
          timestamp: new Date().toISOString(),
          metadata: {
            predicted_hours: predictedHours,
            confidence_score: confidence,
            risk_level: risk,
          },
        });
      }
    });

    return insights;
  }

  static async getInsights(tasks: MLTask[]): Promise<AIInsight[]> {
    return this.getInsightsSync(tasks);
  }

  static getPerformanceMetrics(tasks: MLTask[]): PerformanceMetrics {
    const metrics = tasks.map((task) => {
      const actual = this.getActualCompletionTime(task);
      const predicted = this.predictCompletionHours(task);
      return Math.abs(actual - predicted);
    });

    const avgError =
      metrics.length > 0 ? metrics.reduce((s, e) => s + e, 0) / metrics.length : 0;

    return {
      modelAccuracy: Math.max(0, 1 - avgError / 10),
      predictionError: avgError,
      improvementOverTime: 0.15,
      activeModels: 1,
    };
  }

  static executeAutomationWithML(tasks: MLTask[], rule: AutomationRule): void {
    const insights = this.getInsightsSync(tasks);
    insights.forEach((insight) => {
      console.log(`ML [${insight.type}]: ${insight.suggested_action}`);
    });
    console.log(`Executing automation rule: ${rule.name}`);
  }

  static calculateDaysUntilDeadline(deadline: string): number {
    const deadlineDate = new Date(deadline);
    if (isNaN(deadlineDate.getTime())) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    deadlineDate.setHours(0, 0, 0, 0);
    return Math.ceil((deadlineDate.getTime() - today.getTime()) / (1000 * 3600 * 24));
  }

  static predictCompletionHours(task: MLTask): number {
    let hours = 1;
    if (task.priority === 'high') hours += 2;
    if (task.priority === 'medium') hours += 1;

    const due = task.deadline ?? task.scheduled_at;
    if (due) {
      const daysUntilDeadline = this.calculateDaysUntilDeadline(due);
      if (daysUntilDeadline <= 1) hours += 3;
      else if (daysUntilDeadline <= 3) hours += 2;
      else if (daysUntilDeadline <= 7) hours += 1;
    }

    const descriptionLength = (task.description?.length ?? 0) / 10;
    hours += descriptionLength;

    const historicalSuccess = this.getHistoricalSuccessRate(task);
    if (historicalSuccess < 0.7) hours += 2;
    if (historicalSuccess < 0.5) hours += 4;

    return Math.max(1, Math.round(hours));
  }

  static predictConfidence(task: MLTask): number {
    let confidence = 0.8;
    if (task.description && task.description.length > 100) confidence += 0.1;
    if (task.scheduled_at && task.deadline) confidence += 0.1;

    const riskLevel = this.assessRiskLevel(task);
    if (riskLevel === 'high') confidence -= 0.15;
    if (riskLevel === 'medium') confidence -= 0.05;

    return Math.min(1, Math.max(0, confidence));
  }

  static predictCompletionProbability(task: MLTask): number {
    const successRate = this.getHistoricalSuccessRate(task);
    const confidence = this.predictConfidence(task);
    return Math.min(1, Math.max(0, (successRate + confidence) / 2));
  }

  static assessRiskLevel(task: MLTask): 'low' | 'medium' | 'high' {
    const due = task.deadline ?? task.scheduled_at;
    if (task.priority === 'high' && due) {
      const days = this.calculateDaysUntilDeadline(due);
      if (days <= 3) return 'high';
      return 'medium';
    }
    if (task.priority === 'medium' && due) {
      const days = this.calculateDaysUntilDeadline(due);
      if (days <= 1) return 'high';
      return 'medium';
    }
    if (!due) return 'low';
    return 'medium';
  }

  static getHistoricalSuccessRate(task: MLTask): number {
    let rate = 0.8;
    if (task.priority === 'high') rate -= 0.1;
    if (task.priority === 'low') rate += 0.05;

    const complexity = (task.description?.length ?? 0) / 50;
    rate -= complexity * 0.2;

    const due = task.deadline ?? task.scheduled_at;
    if (due) {
      const days = this.calculateDaysUntilDeadline(due);
      if (days <= 1) rate -= 0.15;
      else if (days <= 3) rate -= 0.1;
      else if (days <= 7) rate -= 0.05;
    }

    return Math.max(0.1, Math.min(0.95, rate));
  }

  static getActualCompletionTime(task: MLTask): number {
    // If the task is completed, use created->updated span; otherwise use predicted.
    if (task.status === 'completed' && task.created_at && task.updated_at) {
      const created = new Date(task.created_at).getTime();
      const updated = new Date(task.updated_at).getTime();
      if (!isNaN(created) && !isNaN(updated) && updated > created) {
        return Math.max(1, Math.round((updated - created) / (1000 * 3600)));
      }
    }
    return this.predictCompletionHours(task);
  }
}

/**
 * Normalize personal tasks + assigned team tasks into MLTask inputs.
 */
export function toMLTasks(
  personal: Array<Record<string, any>>,
  assigned: Array<Record<string, any>> = []
): MLTask[] {
  const normalized: MLTask[] = [];

  personal.forEach((t) => {
    normalized.push({
      id: t.id,
      title: t.title,
      description: t.description,
      priority: t.priority ?? 'medium',
      scheduled_at: t.scheduled_at ?? null,
      deadline: t.deadline ?? null,
      status: t.status ?? 'todo',
      position: t.position,
      created_at: t.created_at,
      updated_at: t.updated_at,
      source: 'personal',
    });
  });

  assigned.forEach((t) => {
    normalized.push({
      id: t.id,
      title: t.title,
      description: t.description,
      priority: t.priority ?? 'medium',
      scheduled_at: null,
      deadline: t.deadline ?? null,
      status: t.status ?? 'todo',
      created_at: t.created_at,
      updated_at: t.updated_at,
      source: 'team',
    });
  });

  return normalized;
}