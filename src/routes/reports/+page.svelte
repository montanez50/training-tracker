<script lang="ts">
  import { onMount } from 'svelte';
  import { liveQuery } from 'dexie';
  import { createDatabase } from '$lib/db/schema';
  import { readReports } from '$lib/db/reports';
  import { attendance, bestSeries, calendarDays, streak } from '$lib/domain/reports';
  import { localDay } from '$lib/domain/workout-date';
  import { exerciseLabel } from '$lib/features/routine/labels';
  import type { RecordedSet, WeightUnit } from '$lib/domain/types';

  const goalKey = 'training-tracker.reports.weekly-goal';
  const date = () => localDay(new Date()).date;
  const asDate = (key: string) => new Date(`${key}T00:00:00Z`);
  const monthFormat = new Intl.DateTimeFormat('es', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', timeZone: 'UTC' });
  const shortFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const number = new Intl.NumberFormat('es', { maximumFractionDigits: 3 });
  const capital = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);
  const summary = (set: RecordedSet) => `${number.format(set.weightMilli / 1000)} ${set.unit} × ${set.reps} reps`;
  const short = (key: string) => shortFormat.format(asDate(key)).replace(/\.?$/, '.');
  const weekLabel = (value: number) => `${value} ${value === 1 ? 'semana' : 'semanas'}`;
  let today = $state(date());
  let month = $state(date().slice(0, 7));
  let selectedDate = $state('');
  let selectedExercise = $state('');
  let pickerOpen = $state(false);
  let picker = $state<HTMLDetailsElement>();
  let pickerTrigger = $state<HTMLElement>();
  let thumbnails = $state.raw(new Map<string, string>());
  let selectedUnit = $state<WeightUnit>('kg');
  let period = $state<4 | 12>(4);
  let goal = $state(3);
  let goalMessage = $state('');
  let error = $state(false);
  let retry = $state(0);
  let data = $state.raw<Awaited<ReturnType<typeof readReports>>>();

  onMount(() => {
    try {
      const stored = Number(localStorage.getItem(goalKey));
      if (Number.isInteger(stored) && stored >= 1 && stored <= 7) goal = stored;
    } catch { /* A denied preference store does not block local history. */ }
    const updateToday = () => {
      const next = date();
      if (month === today.slice(0, 7)) month = next.slice(0, 7);
      today = next;
    };
    window.addEventListener('focus', updateToday);
    const timer = setInterval(updateToday, 60_000);
    return () => { window.removeEventListener('focus', updateToday); clearInterval(timer); };
  });

  $effect(() => {
    void retry;
    error = false;
    const db = createDatabase();
    const subscription = liveQuery(() => readReports(db)).subscribe({
      next: (value) => { data = value; error = false; },
      error: () => { error = true; }
    });
    return () => { subscription.unsubscribe(); db.close(); };
  });

  const sessions = $derived(data?.sessions ?? []);
  const days = $derived(attendance(sessions));
  const names = $derived(new Map((data?.exercises ?? []).map((entry) => [entry.id, exerciseLabel(entry)])));
  const monthDates = $derived([...days.keys()].filter((day) => day.startsWith(`${month}-`)).sort());
  const activeDate = $derived(monthDates.includes(selectedDate) ? selectedDate : monthDates.at(-1));
  const daySessions = $derived(activeDate ? days.get(activeDate) ?? [] : []);
  const exerciseCount = $derived(new Set(daySessions.map(({ log }) => log.exerciseId)).size);
  const setsCount = $derived(daySessions.reduce((count, { log }) => count + log.sets.length, 0));
  const weeks = $derived(streak(days.keys(), today, goal));
  const exerciseIds = $derived(new Set(sessions.map(({ log }) => log.exerciseId)));
  const exercises = $derived((data?.exercises ?? []).filter(({ id }) => exerciseIds.has(id))
    .sort((a, b) => exerciseLabel(a).localeCompare(exerciseLabel(b), 'es')));
  const exercise = $derived(exercises.find(({ id }) => id === selectedExercise) ?? exercises[0]);
  const units = $derived([...new Set(sessions.filter(({ log }) => log.exerciseId === exercise?.id)
    .flatMap(({ log }) => log.sets.map(({ unit }) => unit)))]);
  const unit = $derived(units.includes(selectedUnit) ? selectedUnit : units[0] ?? 'kg');
  const points = $derived(exercise ? bestSeries(sessions, exercise.id, unit, today, period) : []);
  const latest = $derived(points.at(-1));
  const previous = $derived(points.at(-2));
  const chart = $derived.by(() => {
    const weights = points.map(({ set }) => set.weightMilli / 1000);
    const low = weights.reduce((min, value) => Math.min(min, value), Infinity);
    const high = weights.reduce((max, value) => Math.max(max, value), -Infinity);
    if (!weights.length) return { ticks: [], marks: [] };
    const step = Math.max(5, Math.ceil((high - low) / 10) * 5);
    const bottom = Math.floor(low / step) * step;
    const top = Math.max(high, bottom + step * 2);
    const first = +asDate(points[0].date);
    const last = +asDate(points[points.length - 1].date);
    const y = (value: number) => 70 - (value - bottom) * 54 / (top - bottom);
    const startX = top >= 100 ? 36 : 28;
    return {
      ticks: [top, (top + bottom) / 2, bottom].map((value) => ({ value, y: y(value) })),
      startX,
      marks: points.map(({ date, id }, i) => ({ id, x: first === last ? 169 : startX + (+asDate(date) - first) * (310 - startX) / (last - first), y: y(weights[i]) }))
    };
  });

  function moveMonth(offset: number) {
    const current = asDate(`${month}-01`);
    current.setUTCMonth(current.getUTCMonth() + offset);
    month = current.toISOString().slice(0, 7);
    selectedDate = '';
  }

  function changeGoal(value: number) {
    goal = value;
    try {
      localStorage.setItem(goalKey, String(value));
      goalMessage = 'Racha recalculada con la nueva meta.';
    } catch {
      goalMessage = 'La meta cambió para esta visita, pero no se pudo guardar.';
    }
  }

  $effect(() => {
    const urls = new Map<string, string>();
    if (pickerOpen) {
      for (const option of exercises) if (option.thumbnail) urls.set(option.id, URL.createObjectURL(option.thumbnail));
    }
    thumbnails = urls;
    return () => { for (const url of urls.values()) URL.revokeObjectURL(url); };
  });

  function chooseExercise(id: string) {
    selectedExercise = id;
    if (picker) picker.open = false;
    pickerTrigger?.focus();
  }
</script>

<svelte:head><title>Reportes · Registro de entrenamiento</title></svelte:head>

<div class="report">
  <header>
    <h1>Reportes</h1>
    <a class="back support" href="/">Volver a Rutina</a>
  </header>
  {#if error}
    <p class="message" role="alert">No se pudo abrir el historial en este dispositivo.</p>
    <button class="control secondary" type="button" onclick={() => { retry++; }}>Volver a intentar</button>
  {:else if !data}
    <p class="message support" role="status">Cargando reportes…</p>
  {:else}
    <section aria-labelledby="attendance">
      <div class="month-heading">
        <h2 id="attendance">{capital(monthFormat.format(asDate(`${month}-01`)).replace(' de ', ' '))}</h2>
        <span class="support">{monthDates.length} {monthDates.length === 1 ? 'día entrenado' : 'días entrenados'}</span>
      </div>
      <div class="calendar" aria-label="Calendario mensual">
        {#each ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as label (label)}
          <span class="day-name" aria-hidden="true">{label}</span>
        {/each}
        {#each calendarDays(month) as day, index (day ?? index)}
          {#if day && days.has(day)}
            <button class="day" type="button" aria-label={`${capital(dayFormat.format(asDate(day)))}, día entrenado`}
              aria-pressed={day === activeDate} onclick={() => { selectedDate = day; }}>
              <span>{Number(day.slice(-2))}</span>
            </button>
          {:else}
            <span class="day" aria-hidden="true">{day ? Number(day.slice(-2)) : ''}</span>
          {/if}
        {/each}
      </div>
      {#if activeDate}
        <details class="day-detail">
          <summary><strong>{capital(dayFormat.format(asDate(activeDate)))}</strong>
            <span class="support">{exerciseCount} {exerciseCount === 1 ? 'ejercicio' : 'ejercicios'} · {setsCount} {setsCount === 1 ? 'serie' : 'series'}</span>
          </summary>
          <ul>
            {#each daySessions as { log } (`${log.workoutId}:${log.exerciseId}`)}
              <li><b>{names.get(log.exerciseId) ?? 'Ejercicio'}</b> · {log.sets.map(summary).join(' · ')}</li>
            {/each}
          </ul>
        </details>
      {:else}
        <p class="day-detail empty support">Ningún entrenamiento registrado este mes.</p>
      {/if}
      <div class="week">
        <div><span class="score">{weeks.thisWeek} de {goal} {goal === 1 ? 'día' : 'días'}</span><small>Meta de esta semana</small></div>
        <div><b>{weekLabel(weeks.current)} de racha</b><small>Mejor racha: {weekLabel(weeks.best)}</small></div>
      </div>
    </section>

    <section class="progress" aria-labelledby="progress">
      <div class="section-heading">
        <h2 id="progress">Progreso</h2>
        <div class="period" role="group" aria-label="Periodo de la gráfica">
          {#each [4, 12] as range (range)}
            <button type="button" aria-label={`${range} semanas`} aria-pressed={period === range}
              onclick={() => { period = range === 4 ? 4 : 12; }}>{range} sem.</button>
          {/each}
        </div>
      </div>
      {#if exercise}
        <figure>
          <figcaption class="exercise">
            <details class="exercise-picker" bind:this={picker} ontoggle={(event) => { pickerOpen = event.currentTarget.open; }}>
              <summary bind:this={pickerTrigger} aria-label={`Elegir ejercicio. Actual: ${exerciseLabel(exercise)}`}>{exerciseLabel(exercise)}</summary>
              {#if pickerOpen}
                <ul aria-label="Ejercicios con historial">
                  {#each exercises as option (option.id)}
                    <li><button type="button" aria-pressed={exercise.id === option.id} onclick={() => chooseExercise(option.id)}>
                      {#if thumbnails.has(option.id)}<img src={thumbnails.get(option.id)} width="48" height="40" alt="" />{/if}
                      {exerciseLabel(option)}
                    </button></li>
                  {/each}
                </ul>
              {/if}
            </details>
            <span class="support">Mejor serie por sesión</span>
          </figcaption>
          {#if units.length > 1}
            <label class="support">Unidad
              <select value={unit} onchange={(event) => { selectedUnit = event.currentTarget.value === 'lb' ? 'lb' : 'kg'; }}>
                {#each units as option (option)}<option value={option}>{option}</option>{/each}
              </select>
            </label>
          {/if}
          {#if latest}
            <svg class="chart" viewBox="0 0 320 99" aria-hidden="true">
              {#each chart.ticks as tick (tick.value)}
                <line x1={chart.startX} y1={tick.y} x2="310" y2={tick.y}/>
                <text x="0" y={tick.y + 4}>{number.format(tick.value)}</text>
              {/each}
              <polyline fill="none" stroke="var(--color-ice)" stroke-width="2.5" stroke-linejoin="round"
                points={chart.marks.map(({ x, y }) => `${x},${y}`).join(' ')}/>
              {#each chart.marks as { id, x, y } (id)}
                <circle cx={x} cy={y} r="4" fill="var(--color-ice)"/>
              {/each}
              {#if points[0].date !== latest.date}<text x={chart.startX} y="94">{short(points[0].date)}</text>{/if}
              <text x="310" y="94" text-anchor="end">{short(latest.date)}</text>
            </svg>
            <div class="latest">
              <b>{summary(latest.set)}</b>
              <span class="support">{short(latest.date)}{#if previous && latest.set.weightMilli === previous.set.weightMilli && latest.set.reps > previous.set.reps}
                · {latest.set.reps - previous.set.reps} reps más que el {short(previous.date)}{/if}</span>
            </div>
            <details class="series-list">
              <summary>Ver series de la gráfica</summary>
              <ol>{#each points as point (point.id)}<li>{short(point.date)} · {summary(point.set)}</li>{/each}</ol>
            </details>
          {:else}
            <p class="message support">No hay series guardadas para este ejercicio en el periodo.</p>
          {/if}
        </figure>
      {:else}
        <p class="message support">Cuando guardes tus primeras series, verás el progreso aquí.</p>
      {/if}
    </section>

    <details class="report-options">
      <summary>Opciones de reportes</summary>
      <div class="section-heading">
        <button class="control quiet" type="button" onclick={() => moveMonth(-1)}>Mes anterior</button>
        <button class="control quiet" type="button" disabled={month >= today.slice(0, 7)} onclick={() => moveMonth(1)}>Mes siguiente</button>
      </div>
      <label class="support" for="report-goal">Días de entrenamiento por semana</label>
      <select id="report-goal" value={goal} onchange={(event) => changeGoal(Number(event.currentTarget.value))}>
        {#each [1, 2, 3, 4, 5, 6, 7] as value (value)}<option {value}>{value}</option>{/each}
      </select>
      <p class="support" role="status">{goalMessage}</p>
    </details>
  {/if}
</div>

<style>
  .report { padding: max(16px, env(safe-area-inset-top)) clamp(10px,4vw,20px) 28px; overflow-wrap:anywhere; line-height:normal; }
  h1,h2,.score { font-family:var(--font-display); font-weight:850; letter-spacing:-.04em; }
  h1 { font-size:2.15rem; line-height:1; }
  h2 { font-size:1.18rem; line-height:1.15; }
  small,.support { color:var(--color-muted-ink); font-size:.875rem; line-height:1.35; }
  header,.month-heading,.section-heading,.week,.day-detail summary,.exercise,.latest {
    display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;
  }
  header { padding:4px 0 16px; border-bottom:1px solid var(--color-rule); }
  .back { position:relative; padding:4px 8px; border:1px solid var(--color-rule); border-radius:8px; }
  .back::after { content:''; position:absolute; inset:50% 0 auto; height:48px; transform:translateY(-50%); }
  section { margin-top:17px; }
  .month-heading { margin-bottom:5px; }
  .calendar { display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); align-items:center; text-align:center; }
  .day-name { font-size:.75rem; color:var(--color-muted-ink); line-height:26px; }
  .day { display:grid; place-items:center; min-height:48px; min-width:0; }
  button.day { padding:0; border-radius:8px; font-weight:750; color:var(--color-ice); cursor:pointer; }
  button.day span {
    display:grid; place-items:center; min-width:min(100%,34px); min-height:34px;
    border:1px solid var(--color-rule); border-radius:8px; background:var(--color-raised);
  }
  button.day[aria-pressed=true] span { background:var(--color-ice); border-color:var(--color-ice); color:var(--color-ink); }
  .day-detail { border-block:1px solid var(--color-rule); }
  .day-detail summary,.day-detail.empty { padding:10px 0; align-items:baseline; }
  .day-detail summary { cursor:pointer; list-style:none; }
  .day-detail summary::-webkit-details-marker { display:none; }
  .day-detail strong { font-size:.94rem; }
  .day-detail ul { padding:0 0 10px 16px; list-style:disc; }
  .week { padding:11px 0 0; align-items:baseline; }
  .score { font-size:1.24rem; color:var(--color-ice); }
  .week small { display:block; }
  .week > div:last-child { text-align:end; }
  .progress { border-top:1px solid var(--color-rule); padding-top:14px; }
  .period { display:flex; flex-wrap:wrap; gap:4px; }
  .period button { min-width:48px; min-height:48px; padding:0 8px; border-radius:8px; color:var(--color-muted-ink); font-size:.83rem; cursor:pointer; }
  .period button[aria-pressed=true] { background:var(--color-raised); color:var(--color-ice); box-shadow:inset 0 0 0 1px var(--color-rule); }
  figure { margin-top:7px; padding:11px; border-radius:12px; background:var(--color-slate-sheet); border:1px solid var(--color-rule); }
  .exercise { align-items:baseline; }
  .exercise-picker { position:relative; max-width:100%; }
  .exercise-picker summary { list-style:none; font-weight:700; cursor:pointer; }
  .exercise-picker summary::-webkit-details-marker { display:none; }
  .exercise-picker ul {
    position:absolute; z-index:1; inset-block-start:100%; inset-inline-start:0;
    min-width:min(210px,70vw); max-width:70vw; max-height: min(30dvh, 12rem); overflow:auto;
    border:1px solid var(--color-rule); border-radius:8px; padding:4px; background:var(--color-ink);
  }
  .exercise-picker button { display:flex; align-items:center; gap:8px; padding:4px 8px; width:100%; min-height:48px; text-align:start; cursor:pointer; }
  .exercise-picker button[aria-pressed=true] { color:var(--color-ice); background:var(--color-raised); border-radius:6px; }
  .exercise-picker img { object-fit:cover; border-radius:4px; }
  .chart { display:block; width:100%; height:auto; margin:8px 0 3px; overflow:visible; }
  .chart text { font:12px system-ui,sans-serif; fill:var(--color-muted-ink); }
  .chart line { stroke:var(--color-rule); }
  .latest { border-top:1px solid var(--color-rule); padding-top:8px; align-items:baseline; }
  .latest b { color:var(--color-ice); }
  .series-list summary,.report-options summary {
    display:list-item; align-content:center; min-height:48px; width:fit-content; cursor:pointer; color:var(--color-muted-ink);
  }
  ol { padding-left:22px; list-style:decimal; }
  .report-options { margin-top:12px; }
  .report-options select { min-width:48px; min-height:48px; }
  .message { padding-block:12px; }
  @media(max-width:350px) {
    header { justify-content:flex-start; }
    h1 { flex-basis:100%; }
    .week > div:last-child { text-align:start; }
  }
</style>
