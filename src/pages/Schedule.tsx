import { useEffect, useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { format, isToday, isTomorrow, isPast, isSameDay, isBefore, startOfDay, parseISO } from "date-fns";
import {
  CalendarDays, Calendar, Plus, Trash2, Loader2, CheckCircle2,
  Circle, Clock, Flag, Briefcase, ListTodo, KanbanSquare, ArrowLeftCircle, ArrowRightCircle,
  GripVertical, Pencil, Settings2, Lightbulb, Mail, Bell, BellOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import {
  usePersonalTasks, useAssignedWorkspaceTasks,
  type PersonalTask, type PersonalTaskPriority, type PersonalTaskStatus,
} from "@/hooks/usePersonalTasks";
import { usePersonalStages, STAGE_COLORS, colorFor, type PersonalStage } from "@/hooks/usePersonalStages";
import {
  DndContext, PointerSensor, useSensor, useSensors, closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext, horizontalListSortingStrategy, useSortable, arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AppHeader } from "@/components/layout/AppHeader";
import { AppFooter } from "@/components/layout/AppFooter";
import { syncAllToCalendar } from "@/lib/calendarSync";
import { AdvancedMLModelManager, toMLTasks } from "@/lib/ml-advanced";
import { buildEmailDigest, openMailDigest } from "@/lib/emailAutomation";
import {
  loadReminderSettings, saveReminderSettings, requestNotificationPermission,
  notificationPermission, startReminderWatcher, type ReminderSettings,
} from "@/lib/reminders";
import { toast } from "sonner";

const priorityColor: Record<PersonalTaskPriority, string> = {
  low: "bg-blue-500/15 text-blue-600 border-blue-500/30",
  medium: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  high: "bg-red-500/15 text-red-600 border-red-500/30",
};

function formatWhen(iso: string | null) {
  if (!iso) return "No date";
  const d = parseISO(iso);
  if (isToday(d)) return `Today, ${format(d, "h:mm a")}`;
  if (isTomorrow(d)) return `Tomorrow, ${format(d, "h:mm a")}`;
  return format(d, "MMM d, h:mm a");
}

export default function Schedule() {
  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { tasks, isLoading, createTask, updateTask, toggleComplete, deleteTask } = usePersonalTasks();
  const { tasks: assigned, isLoading: assignedLoading } = useAssignedWorkspaceTasks();
  const { stages, createStage, updateStage, deleteStage, reorderStages } = usePersonalStages();
  const [open, setOpen] = useState(false);
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [manageOpen, setManageOpen] = useState(false);
  const [newStageName, setNewStageName] = useState("");
  const [newStageColor, setNewStageColor] = useState("slate");
  const [trainingResult, setTrainingResult] = useState<import("@/lib/ml").ModelTrainingResult | null>(null);
  const [isTraining, setIsTraining] = useState(false);
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(() => loadReminderSettings());
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(() => notificationPermission());

  useEffect(() => {
    const interval = window.setInterval(() => setCurrentTime(new Date()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // Real-life reminders: browser notifications for due-soon and overdue tasks.
  useEffect(() => {
    if (!reminderSettings.enabled) return;
    return startReminderWatcher(
      () => toMLTasks(tasks, assigned),
      () => reminderSettings
    );
  }, [reminderSettings, tasks, assigned]);

  const toggleReminders = async () => {
    if (reminderSettings.enabled) {
      const next = { ...reminderSettings, enabled: false };
      setReminderSettings(next);
      saveReminderSettings(next);
      toast("Task alerts disabled");
      return;
    }
    const perm = await requestNotificationPermission();
    setPermission(perm);
    if (perm === "granted") {
      const next = { ...reminderSettings, enabled: true };
      setReminderSettings(next);
      saveReminderSettings(next);
      toast.success("Task alerts enabled", {
        description: "You'll get browser notifications for due-soon and overdue tasks.",
      });
    } else if (perm === "denied") {
      toast.error("Notifications are blocked", {
        description: "Allow notifications for this site in your browser settings.",
      });
    } else {
      toast.error("Browser notifications are not supported here");
    }
  };

  const handleAddAssignedToPlan = async (t: any) => {
    const res = await createTask({
      title: t.title,
      description: t.description ?? undefined,
      priority: (t.priority as PersonalTaskPriority) || "medium",
      scheduled_at: t.deadline ? new Date(t.deadline).toISOString() : null,
    });
    if (res?.error) {
      toast.error(res.error);
    } else {
      toast.success("Added to your personal plan", { description: t.title });
    }
  };

  // form
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<PersonalTaskPriority>("medium");
  const [scheduledAt, setScheduledAt] = useState("");

  useEffect(() => {
    if (!authLoading && !user) navigate("/auth");
  }, [authLoading, user, navigate]);

  const grouped = useMemo(() => {
    const overdue: PersonalTask[] = [];
    const today: PersonalTask[] = [];
    const upcoming: PersonalTask[] = [];
    const someday: PersonalTask[] = [];
    const done: PersonalTask[] = [];
    for (const t of tasks) {
      if (t.status === "completed") { done.push(t); continue; }
      if (!t.scheduled_at) { someday.push(t); continue; }
      const d = parseISO(t.scheduled_at);
      if (isToday(d)) today.push(t);
      else if (isPast(d)) overdue.push(t);
      else upcoming.push(t);
    }
    return { overdue, today, upcoming, someday, done };
  }, [tasks]);

  // Group tasks by custom stage. Tasks without a stage_id fall back by legacy status.
  const tasksByStage = useMemo(() => {
    const map: Record<string, PersonalTask[]> = {};
    stages.forEach(s => { map[s.id] = []; });
    const firstTodo = stages.find(s => !s.is_done) ?? stages[0];
    const firstDone = stages.find(s => s.is_done);
    const inProgress = stages.find(s => /progress|ongoing|doing/i.test(s.name)) ?? firstTodo;
    for (const t of tasks) {
      let target: PersonalStage | undefined;
      if (t.stage_id && map[t.stage_id]) target = stages.find(s => s.id === t.stage_id);
      else if (t.status === 'completed') target = firstDone ?? firstTodo;
      else if (t.status === 'ongoing') target = inProgress;
      else target = firstTodo;
      if (target) map[target.id].push(t);
    }
    return map;
  }, [tasks, stages]);

  // Personal plans use their scheduled time; assigned team tasks use their deadline.
  const calendarItems = useMemo(() => [
    ...tasks.filter(t => t.scheduled_at).map(task => ({
      id: `personal-${task.id}`,
      title: task.title,
      date: parseISO(task.scheduled_at as string),
      source: "personal" as const,
      task,
    })),
    ...assigned.filter(t => t.deadline).map(task => ({
      id: `team-${task.id}`,
      title: task.title,
      date: parseISO(task.deadline),
      source: "team" as const,
      task,
    })),
  ], [tasks, assigned]);

  const scheduledDays = useMemo(() =>
    new Set(calendarItems.map(item => format(item.date, 'yyyy-MM-dd')))
  , [calendarItems]);

  const selectedDayItems = useMemo(() => calendarItems
    .filter(item => isSameDay(item.date, selectedDay))
    .sort((a, b) => a.date.getTime() - b.date.getTime())
  , [calendarItems, selectedDay]);

  const todayItems = calendarItems.filter(item => isToday(item.date));
  const overdueCount = calendarItems.filter(item =>
    item.task.status !== "completed" && isBefore(startOfDay(item.date), startOfDay(currentTime))
  ).length;
  
  // ML-powered insights and automation features
  const mlInsights = useMemo(() => {
    if (tasks.length === 0 && assigned.length === 0) return [];
    return AdvancedMLModelManager.getInsightsSync(toMLTasks(tasks, assigned)).slice(0, 3);
  }, [tasks, assigned]);

  // All tasks (personal + assigned team tasks) formatted for calendar export.
  const calendarExportTasks = useMemo(() => [
    ...tasks.filter(t => t.scheduled_at).map(t => ({
      id: t.id,
      title: t.title,
      description: t.description,
      scheduled_at: t.scheduled_at,
      source: "personal" as const,
      priority: t.priority,
    })),
    ...assigned.filter((t: any) => t.deadline).map((t: any) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      deadline: t.deadline,
      source: "team" as const,
      workspace: t.workspace,
    })),
  ], [tasks, assigned]);

  const handleSyncCalendar = () => {
    syncAllToCalendar(calendarExportTasks, { filename: "teamflow-tasks.ics" });
  };

  const handleMailPlan = () => {
    const digest = buildEmailDigest(tasks, assigned);
    openMailDigest(digest);
  };

  const submit = async () => {
    if (!title.trim()) return;
    await createTask({
      title: title.trim(),
      description: description.trim() || undefined,
      priority,
      scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
    });
    setTitle(""); setDescription(""); setPriority("medium"); setScheduledAt("");
    setOpen(false);
  };

  const moveToStage = (t: PersonalTask, stage: PersonalStage) => {
    const status: PersonalTaskStatus = stage.is_done
      ? 'completed'
      : stages[0]?.id === stage.id ? 'todo' : 'ongoing';
    return updateTask(t.id, {
      stage_id: stage.id,
      status,
      completed_at: stage.is_done ? new Date().toISOString() : null,
    });
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const onStageDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const ids = stages.map(s => s.id);
    const oldIdx = ids.indexOf(String(active.id));
    const newIdx = ids.indexOf(String(over.id));
    if (oldIdx < 0 || newIdx < 0) return;
    reorderStages(arrayMove(ids, oldIdx, newIdx));
  };

  if (authLoading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const renderTask = (t: PersonalTask) => (
    <Card key={t.id} className="p-4 flex items-start gap-3 hover:shadow-md transition-shadow">
      <button
        onClick={() => toggleComplete(t)}
        className="mt-0.5 text-muted-foreground hover:text-primary transition-colors"
        aria-label="Toggle complete"
      >
        {t.status === "completed"
          ? <CheckCircle2 className="h-5 w-5 text-success" />
          : <Circle className="h-5 w-5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <h3 className={`font-medium ${t.status === "completed" ? "line-through text-muted-foreground" : ""}`}>
            {t.title}
          </h3>
          <Badge variant="outline" className={priorityColor[t.priority]}>
            <Flag className="h-3 w-3 mr-1" />{t.priority}
          </Badge>
        </div>
        {t.description && (
          <p className="text-sm text-muted-foreground mt-1">{t.description}</p>
        )}
        <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />{formatWhen(t.scheduled_at)}
          </span>
        </div>
      </div>
      <Button variant="ghost" size="icon" onClick={() => deleteTask(t.id)} aria-label="Delete">
        <Trash2 className="h-4 w-4" />
      </Button>
    </Card>
  );

  const Section = ({ title, items }: { title: string; items: PersonalTask[] }) => items.length === 0 ? null : (
    <div className="space-y-2">
      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide px-1">
        {title} <span className="text-xs">({items.length})</span>
      </h2>
      <div className="space-y-2">{items.map(renderTask)}</div>
    </div>
  );

  const KanbanCard = ({ t, prev, next }: { t: PersonalTask; prev?: PersonalStage; next?: PersonalStage }) => (
    <Card className="p-3 space-y-2 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <h4 className="font-medium text-sm leading-snug">{t.title}</h4>
        <Badge variant="outline" className={priorityColor[t.priority]}>
          <Flag className="h-3 w-3 mr-1" />{t.priority}
        </Badge>
      </div>
      {t.description && (
        <p className="text-xs text-muted-foreground line-clamp-2">{t.description}</p>
      )}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <Clock className="h-3 w-3" />{formatWhen(t.scheduled_at)}
        </span>
      </div>
      <div className="flex items-center gap-1 pt-1 border-t border-border/50">
        {prev && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs"
            onClick={() => moveToStage(t, prev)} title={`Move to ${prev.name}`}>
            <ArrowLeftCircle className="h-3.5 w-3.5 mr-1" />{prev.name}
          </Button>
        )}
        {next && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-xs ml-auto"
            onClick={() => moveToStage(t, next)} title={`Move to ${next.name}`}>
            {next.name}
            <ArrowRightCircle className="h-3.5 w-3.5 ml-1" />
          </Button>
        )}
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => deleteTask(t.id)}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </Card>
  );

  const SortableKanbanColumn = ({ stage, items, prev, next }: {
    stage: PersonalStage; items: PersonalTask[]; prev?: PersonalStage; next?: PersonalStage;
  }) => {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
      useSortable({ id: stage.id });
    const style = {
      transform: CSS.Transform.toString(transform),
      transition,
      opacity: isDragging ? 0.6 : 1,
    };
    const c = colorFor(stage.color);
    return (
      <div ref={setNodeRef} style={style} className="flex-shrink-0 w-[280px]">
        <div className={`rounded-xl p-3 min-h-[400px] ${c.tint}`}>
          <div className="flex items-center justify-between mb-3 px-1">
            <div className="flex items-center gap-2 min-w-0">
              <button {...attributes} {...listeners}
                className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground"
                aria-label="Reorder stage">
                <GripVertical className="h-4 w-4" />
              </button>
              <span className={`h-2 w-2 rounded-full ${c.dot}`} />
              <h4 className="font-semibold text-sm truncate">{stage.name}</h4>
            </div>
            <Badge variant="secondary" className="h-5 px-2 text-xs">{items.length}</Badge>
          </div>
          <div className="space-y-2">
            {items.map(t => <KanbanCard key={t.id} t={t} prev={prev} next={next} />)}
            {items.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-6">No tasks</p>
            )}
          </div>
        </div>
      </div>
    );
  };

  const runLocalModel = async () => {
    setIsTraining(true);
    try {
      const res = await AdvancedMLModelManager.trainModel(toMLTasks(tasks, assigned), {
        epochs: 120,
        batchSize: 32,
      });
      setTrainingResult(res);
    } finally {
      setIsTraining(false);
    }
  };

  // ML Insights Card
  const mlInsightsCard = useMemo(() => {
    return (
      <Card className="p-4 bg-primary/5 border-primary/20 mb-6">
        <div className="flex items-start gap-3">
          <Lightbulb className="h-5 w-5 shrink-0 text-primary" />
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="font-semibold text-sm text-primary uppercase tracking-wide">AI Insights (Local ML)</h3>
              <Button size="sm" variant="outline" onClick={runLocalModel} disabled={isTraining}>
                {isTraining ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
                {isTraining ? "Training..." : "Train local model"}
              </Button>
            </div>
            {trainingResult && (
              <div className="mb-3 flex flex-wrap gap-2 text-xs">
                <Badge variant="secondary">Accuracy {(trainingResult.metrics.accuracy * 100).toFixed(0)}%</Badge>
                <Badge variant="secondary">F1 {(trainingResult.metrics.f1_score * 100).toFixed(0)}%</Badge>
                <Badge variant="secondary">Precision {(trainingResult.metrics.precision * 100).toFixed(0)}%</Badge>
                <Badge variant="secondary">Recall {(trainingResult.metrics.recall * 100).toFixed(0)}%</Badge>
                <Badge variant="secondary">Samples {trainingResult.metrics.samples_trained}</Badge>
                <Badge variant="secondary">Model {trainingResult.modelVersion}</Badge>
              </div>
            )}
            {mlInsights.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No insights yet. Add tasks with deadlines or schedules to get local ML suggestions.
              </p>
            ) : (
              <div className="space-y-2">
                {mlInsights.map((insight) => (
                  <div key={insight.id} className="p-3 rounded-lg bg-secondary/5 border-secondary/20 text-sm">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium">{insight.suggested_action}</p>
                        <p className="text-xs text-muted-foreground">{insight.description}</p>
                      </div>
                      <span className={`text-xs rounded bg-primary/10 text-primary px-2 py-1 ${insight.confidence > 0.8 ? 'text-primary' : ''}`}>
                        {Math.round(insight.confidence * 100)}% confidence
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Card>
    );
  }, [mlInsights, trainingResult, isTraining]);

  return (
    <div className="flex min-h-screen flex-col bg-wallpaper page-transition">
      <AppHeader
        title="My Schedule"
        subtitle="Personal planning and assigned work"
        backTo="/dashboard"
        backLabel="Back to dashboard"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={reminderSettings.enabled ? "default" : "outline"}
              onClick={toggleReminders}
              title={
                reminderSettings.enabled
                  ? "Task alerts are on — click to turn off"
                  : permission === "denied"
                  ? "Notifications blocked in browser settings"
                  : "Enable browser alerts for due-soon and overdue tasks"
              }
            >
              {reminderSettings.enabled ? (
                <Bell className="h-4 w-4 mr-2" />
              ) : (
                <BellOff className="h-4 w-4 mr-2" />
              )}
              {reminderSettings.enabled ? "Alerts on" : "Enable alerts"}
            </Button>
            <Button variant="outline" onClick={handleMailPlan}>
              <Mail className="h-4 w-4 mr-2" />Mail my plan
            </Button>
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button><Plus className="h-4 w-4 mr-2" />New Task</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>New Personal Task</DialogTitle></DialogHeader>
                <div className="space-y-3">
                  <Input placeholder="Task title" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
                  <Textarea placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Schedule</label>
                      <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
                    </div>
                    <div>
                      <label className="text-xs text-muted-foreground mb-1 block">Priority</label>
                      <Select value={priority} onValueChange={(v) => setPriority(v as PersonalTaskPriority)}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">Low</SelectItem>
                          <SelectItem value="medium">Medium</SelectItem>
                          <SelectItem value="high">High</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                  <Button onClick={submit} disabled={!title.trim()}>Add Task</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        }
      />

      <main className="container py-8 max-w-6xl">
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="flex items-center gap-3 p-4">
            <Clock className="h-5 w-5 shrink-0 text-primary" />
            <div><p className="text-xs text-muted-foreground">Local time</p><p className="font-semibold tabular-nums">{format(currentTime, "h:mm a")}</p></div>
          </Card>
          <Card className="flex items-center gap-3 p-4">
            <CalendarDays className="h-5 w-5 shrink-0 text-primary" />
            <div><p className="text-xs text-muted-foreground">Planned today</p><p className="font-semibold">{todayItems.length} {todayItems.length === 1 ? "item" : "items"}</p></div>
          </Card>
          <Card className="flex items-center gap-3 p-4">
            <Calendar className="h-5 w-5 shrink-0 text-primary" />
            <div>
              <p className="text-xs text-muted-foreground">Sync to calendar</p>
              <Button size="sm" onClick={handleSyncCalendar} className="mt-1">Export .ics</Button>
            </div>
          </Card>
          <Card className="flex items-center gap-3 p-4">
            <Flag className="h-5 w-5 shrink-0 text-destructive" />
            <div><p className="text-xs text-muted-foreground">Past due</p><p className="font-semibold">{overdueCount}</p></div>
          </Card>
          <Card className="flex items-center gap-3 p-4">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
            <div><p className="text-xs text-muted-foreground">Personal completed</p><p className="font-semibold">{tasks.filter(t => t.status === "completed").length}</p></div>
          </Card>
        </div>
        {mlInsightsCard}
        <Tabs defaultValue="calendar">
          <TabsList className="mb-6 flex h-auto flex-wrap">
            <TabsTrigger value="calendar" className="gap-2">
              <CalendarDays className="h-4 w-4" />Calendar
            </TabsTrigger>
            <TabsTrigger value="personal" className="gap-2">
              <ListTodo className="h-4 w-4" />Personal ({tasks.filter(t => t.status !== 'completed').length})
            </TabsTrigger>
            <TabsTrigger value="kanban" className="gap-2">
              <KanbanSquare className="h-4 w-4" />My Workflow
            </TabsTrigger>
            <TabsTrigger value="assigned" className="gap-2">
              <Briefcase className="h-4 w-4" />Assigned to me ({assigned.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="personal" className="space-y-6">
            {isLoading ? (
              <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            ) : tasks.length === 0 ? (
              <Card className="p-12 text-center">
                <CalendarDays className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                <h3 className="font-semibold mb-1">No personal tasks yet</h3>
                <p className="text-sm text-muted-foreground mb-4">Start planning your day — add a task to get going.</p>
                <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4 mr-2" />Add your first task</Button>
              </Card>
            ) : (
              <>
                <Section title="Overdue" items={grouped.overdue} />
                <Section title="Today" items={grouped.today} />
                <Section title="Upcoming" items={grouped.upcoming} />
                <Section title="Someday" items={grouped.someday} />
                <Section title="Completed" items={grouped.done} />
              </>
            )}
          </TabsContent>

          <TabsContent value="kanban">
            {isLoading ? (
              <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            ) : (
              <>
                <div className="flex items-center justify-between mb-3">
                  <p className="text-xs text-muted-foreground">
                    Drag the handle to reorder stages. Click <Settings2 className="inline h-3 w-3" /> to customize.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setManageOpen(true)}>
                    <Settings2 className="h-4 w-4 mr-2" />Customize stages
                  </Button>
                </div>
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onStageDragEnd}>
                  <SortableContext items={stages.map(s => s.id)} strategy={horizontalListSortingStrategy}>
                    <div className="flex gap-4 overflow-x-auto pb-4">
                      {stages.map((stage, i) => (
                        <SortableKanbanColumn
                          key={stage.id}
                          stage={stage}
                          items={tasksByStage[stage.id] || []}
                          prev={stages[i - 1]}
                          next={stages[i + 1]}
                        />
                      ))}
                      <div className="flex-shrink-0 w-[280px]">
                        <button
                          onClick={() => setManageOpen(true)}
                          className="w-full h-full min-h-[120px] rounded-xl border-2 border-dashed border-border hover:border-primary/40 hover:bg-muted/30 transition-colors flex items-center justify-center text-sm text-muted-foreground"
                        >
                          <Plus className="h-4 w-4 mr-2" />Add stage
                        </button>
                      </div>
                    </div>
                  </SortableContext>
                </DndContext>
              </>
            )}
          </TabsContent>

          <TabsContent value="calendar">
            <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)]">
              <Card className="p-3 w-fit">
                <CalendarComponent
                  mode="single"
                  selected={selectedDay}
                  onSelect={(d) => d && setSelectedDay(d)}
                  modifiers={{
                    hasTask: (date) => scheduledDays.has(format(date, 'yyyy-MM-dd')),
                  }}
                  modifiersClassNames={{
                    hasTask: 'relative after:absolute after:bottom-1 after:left-1/2 after:-translate-x-1/2 after:h-1 after:w-1 after:rounded-full after:bg-primary',
                  }}
                  className="pointer-events-auto"
                />
              </Card>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold">
                    {format(selectedDay, 'EEEE, MMMM d')}
                  </h3>
                  <Badge variant="secondary">{selectedDayItems.length} item{selectedDayItems.length === 1 ? '' : 's'}</Badge>
                </div>
                {selectedDayItems.length === 0 ? (
                  <Card className="p-8 text-center">
                    <CalendarDays className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
                    <p className="text-sm text-muted-foreground">Nothing scheduled for this day.</p>
                    <Button size="sm" className="mt-3" onClick={() => {
                      setScheduledAt(format(selectedDay, "yyyy-MM-dd'T'09:00"));
                      setOpen(true);
                    }}>
                      <Plus className="h-4 w-4 mr-1" />Add task
                    </Button>
                  </Card>
                ) : (
                  selectedDayItems.map(item => item.source === "personal" ? (
                    <div key={item.id} className="space-y-2">
                      <Badge variant="outline">Personal</Badge>
                      {renderTask(item.task)}
                    </div>
                  ) : (
                    <Card key={item.id} className="flex items-start gap-3 p-4">
                      <Briefcase className="mt-1 h-4 w-4 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h3 className="font-medium">{item.title}</h3>
                          <Badge variant="outline">Team · {item.task.status}</Badge>
                        </div>
                        {item.task.description && <p className="mt-1 text-sm text-muted-foreground">{item.task.description}</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="flex items-center gap-1"><Clock className="h-3 w-3" />Due {format(item.date, "h:mm a")}</span>
                          {item.task.workspace?.name && (
                            <Link to={`/workspace/${item.task.workspace.id}`} className="hover:text-primary">
                              {item.task.workspace.name}
                            </Link>
                          )}
                        </div>
                      </div>
                    </Card>
                  ))
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="assigned" className="space-y-2">
            {assignedLoading ? (
              <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            ) : assigned.length === 0 ? (
              <Card className="p-12 text-center">
                <Briefcase className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
                <h3 className="font-semibold mb-1">No assigned tasks</h3>
                <p className="text-sm text-muted-foreground">Tasks assigned to you across workspaces will appear here.</p>
              </Card>
            ) : (
              assigned.map((t: any) => (
                <Card key={t.id} className="p-4 flex items-start gap-3">
                  <div className="mt-1"><Briefcase className="h-4 w-4 text-primary" /></div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="font-medium">{t.title}</h3>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline">{t.status}</Badge>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2 text-xs"
                          onClick={() => handleAddAssignedToPlan(t)}
                          title="Copy this team task into your personal plan"
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" />Add to my plan
                        </Button>
                      </div>
                    </div>
                    {t.description && <p className="text-sm text-muted-foreground mt-1">{t.description}</p>}
                    <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {t.deadline ? format(parseISO(t.deadline), "MMM d, h:mm a") : "No deadline"}
                      </span>
                      {t.workspace?.name && (
                        <Link to={`/workspace/${t.workspace.id}`} className="hover:text-primary transition-colors">
                          in {t.workspace.name}
                        </Link>
                      )}
                    </div>
                  </div>
                </Card>
              ))
            )}
          </TabsContent>
        </Tabs>
      </main>

      <AppFooter />
    </div>
  );
}