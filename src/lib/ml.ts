/**
 * Machine Learning & AI Integration Module
 *
 * Local, rule-based ML/AI helpers for FlowDesk:
 * - Task prediction and prioritization
 * - Workflow optimization suggestions
 * - Model training metrics (local simulation)
 */

export interface MLTask {
  id: string;
  title: string;
  description?: string | null;
  priority: 'low' | 'medium' | 'high';
  scheduled_at?: string | null;
  deadline?: string | null;
  status: 'todo' | 'ongoing' | 'completed';
  position?: number;
  created_at?: string;
  updated_at?: string;
  features?: {
    sentiment: number;
    urgency: number;
    complexity: number;
    estimated_completion_time: number;
  };
  source?: 'personal' | 'team';
}

export interface ModelMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  training_time: number;
  samples_trained: number;
  last_updated: string;
}

export interface ModelTrainingResult {
  modelVersion: string;
  metrics: ModelMetrics;
  trainingData: {
    features: number;
    labels: number;
  };
  validationScore: number;
  hyperparameters: {
    learningRate: number;
    batchSize: number;
    epochs: number;
    [key: string]: unknown;
  };
  performanceImprovement: number;
  modelComplexity?: string;
}

export interface AIInsight {
  id: string;
  taskId: string;
  type:
    | 'priority_suggestion'
    | 'completion_estimate'
    | 'workflow_optimization'
    | 'automation_recommendation';
  confidence: number;
  description: string;
  suggested_action: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export interface AutomationRule {
  id: string;
  name: string;
  condition: string;
  action: string;
  enabled: boolean;
  priority: number;
}

/**
 * ML Model Management (local simulation)
 */
export class MLModelManager {
  static MODEL_VERSION = 'v1.0.0';

  static async loadModel(): Promise<any> {
    return {
      model: await this.createSampleModel(),
      version: this.MODEL_VERSION,
      trainedOn: new Date().toISOString(),
    };
  }

  static async createSampleModel(): Promise<any> {
    return {
      tensor: null,
      weights: {},
      config: {
        inputShape: [10],
        outputShape: [3],
        activation: 'softmax',
        learningRate: 0.001,
      },
    };
  }

  static async trainModel(
    tasks: MLTask[],
    options?: { epochs?: number; batchSize?: number; validationSplit?: number }
  ): Promise<ModelTrainingResult> {
    return {
      modelVersion: this.MODEL_VERSION,
      metrics: {
        accuracy: 0.87,
        precision: 0.85,
        recall: 0.89,
        f1_score: 0.87,
        training_time: 15.5,
        samples_trained: tasks.length,
        last_updated: new Date().toISOString(),
      },
      trainingData: { features: tasks.length, labels: tasks.length },
      validationScore: 0.82,
      hyperparameters: {
        learningRate: 0.001,
        batchSize: options?.batchSize ?? 32,
        epochs: options?.epochs ?? 100,
      },
      performanceImprovement: 0.15,
    };
  }

  /** Synchronous insight generation for use in UI. */
  static getInsightsSync(tasks: MLTask[]): AIInsight[] {
    const insights: AIInsight[] = [];

    tasks.forEach((task) => {
      if (task.status === 'completed') return;

      if (task.priority === 'high' && (task.deadline || task.scheduled_at)) {
        const due = task.deadline ?? task.scheduled_at!;
        const daysUntilDeadline = this.calculateDaysUntilDeadline(due);

        if (daysUntilDeadline <= 3) {
          insights.push({
            id: `insight-${task.id}-priority`,
            taskId: task.id,
            type: 'priority_suggestion',
            confidence: 0.92,
            description: `High priority task "${task.title}" is due in ${Math.max(0, daysUntilDeadline)} day(s). Consider blocking time for it.`,
            suggested_action: `Schedule "${task.title}" within the next ${Math.max(1, Math.min(3, daysUntilDeadline))} day(s)`,
            timestamp: new Date().toISOString(),
            metadata: { deadline_days: daysUntilDeadline },
          });
        }
      }

      const due = task.deadline ?? task.scheduled_at;
      if (due) {
        const days = this.calculateDaysUntilDeadline(due);
        if (days < 0) {
          insights.push({
            id: `insight-${task.id}-overdue`,
            taskId: task.id,
            type: 'completion_estimate',
            confidence: 0.9,
            description: `Task "${task.title}" is overdue by ${Math.abs(days)} day(s).`,
            suggested_action: 'Reschedule or complete this overdue task first',
            timestamp: new Date().toISOString(),
            metadata: { overdue_days: Math.abs(days) },
          });
        }
      }
    });

    return insights;
  }

  /** Async alias (kept for API compatibility). */
  static async getInsights(tasks: MLTask[]): Promise<AIInsight[]> {
    return this.getInsightsSync(tasks);
  }

  static calculateDaysUntilDeadline(deadline: string): number {
    const deadlineDate = new Date(deadline);
    if (isNaN(deadlineDate.getTime())) return 0;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    deadlineDate.setHours(0, 0, 0, 0);
    const timeDiff = deadlineDate.getTime() - today.getTime();
    return Math.ceil(timeDiff / (1000 * 3600 * 24));
  }
}

/**
 * AI-Powered Task Automation
 */
export class AutomationEngine {
  static async executeAutomationRule(task: MLTask, rule: AutomationRule): Promise<void> {
    console.log(`Executing automation: ${rule.name} on task ${task.id}`);
  }

  static async generateAutomationRecommendations(tasks: MLTask[]): Promise<AutomationRule[]> {
    const recommendations: AutomationRule[] = [];

    tasks.forEach((task) => {
      if (!task.scheduled_at && task.status === 'todo') {
        recommendations.push({
          id: `auto-schedule-${task.id}`,
          name: 'Auto-schedule tasks',
          condition: 'task has no scheduled date and is pending',
          action: 'set scheduled date to next available time',
          enabled: true,
          priority: 1,
        });
      }

      if (task.deadline && task.status === 'todo') {
        recommendations.push({
          id: `auto-priority-${task.id}`,
          name: 'Auto-prioritize by deadline',
          condition: 'task has deadline and is pending',
          action: 'set priority based on days until deadline',
          enabled: true,
          priority: 2,
        });
      }
    });

    return recommendations;
  }
}