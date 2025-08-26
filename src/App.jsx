import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DndContext, DragOverlay, closestCorners, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { fetchItems, reorder as apiReorder, resetServer, setSelected } from './api';

function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Row({ item, listeners, attributes, isDragging, transform, transition, onToggle }) {
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <div className={`row ${isDragging ? 'dragging' : ''}`} style={style} {...attributes} {...listeners}>
      <input
        type="checkbox"
        checked={item.selected}
        onChange={(e) => onToggle(item.id, e.target.checked)}
      />
      <div className="id">#{item.id}</div>
    </div>
  );
}

function SortableRow({ item, onToggle }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  return (
    <div ref={setNodeRef}>
      <Row
        item={item}
        listeners={listeners}
        attributes={attributes}
        isDragging={isDragging}
        transform={transform}
        transition={transition}
        onToggle={onToggle}
      />
    </div>
  );
}

export default function App() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 350);

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ['items', debounced],
    queryFn: async ({ pageParam = 0 }) => {
      return fetchItems({ offset: pageParam, limit: 20, q: debounced });
    },
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.nextOffset : undefined),
    initialPageParam: 0,
    staleTime: 0,
  });

  const items = useMemo(() => {
    if (!data) return [];
    return data.pages.flatMap(p => p.items);
  }, [data]);

  const selMutation = useMutation({
    mutationFn: ({ ids, selected }) => setSelected(ids, selected),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['items'] }),
  });

  const onToggle = (id, selected) => selMutation.mutate({ ids: [id], selected });

  const selectVisible = (flag) => {
    if (!items.length) return;
    selMutation.mutate({ ids: items.map(i => i.id), selected: flag });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor)
  );

  const [activeId, setActiveId] = useState(null);

  const onDragStart = (e) => {
    setActiveId(e.active.id);
  };

  const onDragEnd = async (e) => {
    const { active, over } = e;
    setActiveId(null);
    if (!over || active.id === over.id) return;

    const oldIndex = items.findIndex(x => x.id === active.id);
    const newIndex = items.findIndex(x => x.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const newOrder = arrayMove(items.map(i => i.id), oldIndex, newIndex);
    const idx = newOrder.indexOf(active.id);
    const beforeId = idx > 0 ? newOrder[idx - 1] : null;
    const afterId = idx < newOrder.length - 1 ? newOrder[idx + 1] : null;

    qc.setQueryData(['items', debounced], (prev) => {
      if (!prev) return prev;
      const pages = prev.pages.map(p => ({ ...p, items: p.items.slice() }));
      const flat = pages.flatMap(p => p.items);
      const old = flat.findIndex(x => x.id === active.id);
      const newPos = flat.findIndex(x => x.id === over.id);
      if (old !== -1 && newPos !== -1) {
        const reordered = arrayMove(flat, old, newPos);
        const newPages = [];
        for (let i = 0; i < reordered.length; i += 20) {
          newPages.push({ items: reordered.slice(i, i + 20), hasMore: true, nextOffset: 0 });
        }
        return { pageParams: prev.pageParams, pages: newPages };
      }
      return prev;
    });

    try {
      await apiReorder(active.id, beforeId, afterId);
      qc.invalidateQueries({ queryKey: ['items', debounced] });
    } catch (err) {
      console.error(err);
      qc.invalidateQueries({ queryKey: ['items', debounced] });
    }
  };

  const sentinelRef = useRef(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      const first = entries[0];
      if (first.isIntersecting && hasNextPage && !isFetchingNextPage) {
        fetchNextPage();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const onReset = async () => {
    await resetServer();
    refetch();
  };

  return (
    <>
      <header>
        <div className="container">
          <div className="controls">
            <input
              type="text"
              placeholder="Поиск по id (подстрока)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button onClick={() => selectVisible(true)}>Выбрать видимые</button>
            <button onClick={() => selectVisible(false)}>Снять выбор (видимые)</button>
            <button onClick={onReset}>Сбросить сортировку/выбор</button>
            <span className="badge">Загружается по 20</span>
          </div>
        </div>
      </header>

      <div className="container">
        <table className="table">
          <thead>
            <tr>
              <th style={{width: 60}}>Выбор</th>
              <th>ID</th>
            </tr>
          </thead>
        </table>

        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
        >
          <SortableContext items={items.map(i => i.id)} strategy={verticalListSortingStrategy}>
            {items.map((item) => (
              <SortableRow key={item.id} item={item} onToggle={onToggle} />
            ))}
          </SortableContext>
          <DragOverlay>{}</DragOverlay>
        </DndContext>

        <div ref={sentinelRef} className="footer">
          {hasNextPage ? (isFetchingNextPage ? 'Загрузка…' : 'Прокрутите, чтобы подгрузить ещё') : 'Больше элементов нет'}
        </div>
      </div>
    </>
  );
}
