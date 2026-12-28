import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  MiniScene,
  useDestroyScene,
  useInfiniteScenesMe,
  usePatchScene,
} from "@math3d/api";
import { debounce } from "lodash-es";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useRouteSceneKey } from "@/services/navigation/urlState";
import { Icon } from "@iconify/react/offline";
import moreVertical from "@iconify-icons/lucide/more-vertical";
import archiveIcon from "@iconify-icons/lucide/archive";
import archiveRestore from "@iconify-icons/lucide/archive-restore";
import trash2 from "@iconify-icons/lucide/trash-2";
import Button from "@/ui/Button";
import RetryButton from "@/ui/Button/RetryButton";
import Checkbox from "@/ui/Checkbox";
import { Drawer } from "@/ui/Drawer";
import IconButton from "@/ui/IconButton";
import LoadingSpinner from "@/ui/LoadingSpinner";
import { Menu } from "@/ui/Menu";
import TextField from "@/ui/TextField";
import { TextButton } from "@/ui/TextLink";
import { u } from "@/util/styles";
import { useKeptFailure } from "@/util/hooks";
import { useAuthStatus } from "@/services/auth/useAuthStatus";
import { useSignInDialog } from "@/services/overlays/useSignInDialog";
import { useOverlay } from "@/services/overlays/useOverlay";
import { homeLink } from "@/services/navigation/links";
import { dismissToast, showToast } from "@/ui/Toast/toasts";
import { ListType } from "@/services/overlays/search";
import DeleteSceneDialog from "./DeleteSceneDialog";
import LoadFailed from "./LoadFailed";
import SceneCard from "./SceneCard/SceneCard";
import { MY_SCENES_PAGE_SIZE, cardTitle } from "./constants";
import useSceneLinks from "./useSceneLinks";
import styles from "./ScenesList.module.css";

const SCROLL_ID = "my-scenes-scroll";

const titleOf = (scene: MiniScene) => cardTitle(scene.title);

const countMessage = (count: number) => {
  if (count === 0) return "No scenes";
  return count === 1 ? "1 scene" : `${count} scenes`;
};

/*
 * Cards are found in the DOM when focus moves, not tracked with refs: Link and
 * Button merge refs into a new callback each render, so a ref map is briefly
 * empty during the very commit in which a closing dialog restores focus.
 */
const cardLink = (href: string) =>
  document
    .getElementById(SCROLL_ID)
    ?.querySelector<HTMLAnchorElement>(`a[href="${href}"]`) ?? null;

const MyScenesList: React.FC = () => {
  const sceneKey = useRouteSceneKey();
  const links = useSceneLinks(ListType.Me);
  const navigate = useNavigate();
  const router = useRouter();
  const cardFor = (key: string) =>
    cardLink(router.buildLocation(links.link(key)).publicHref);
  const cardMenuButton = (key: string) =>
    cardFor(key)?.closest("li")?.querySelector("button") ?? null;
  const [filterText, setFilterText] = useState("");
  const [filterValue, setFilterValue] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  // Keyed per message, so a repeated message is still announced.
  const [status, setStatus] = useState({ text: "", id: 0 });
  const announce = (text: string) =>
    setStatus((prev) => ({ text, id: prev.id + 1 }));
  const [deleteTarget, setDeleteTarget] = useState<MiniScene | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  // Archive builds its own toast: the copy names the scene, which the
  // mutation's variables don't carry.
  const patch = usePatchScene({ meta: { errorToast: false } });
  // A failed delete shows in its confirmation dialog.
  const destroy = useDestroyScene({ meta: { errorToast: false } });

  const filterRef = useRef<HTMLInputElement>(null);
  // Where the delete dialog returns focus: a neighbor's card after a delete
  // (null: the filter field), else the scene's own menu button.
  const deleteFocus = useRef<{ deleted: boolean; key: string | null }>({
    deleted: false,
    key: null,
  });
  const announceCount = useRef(false);

  const debouncedSetFilterValue = useMemo(
    () =>
      debounce((value: string) => {
        setFilterValue((prev) => {
          if (prev !== value) announceCount.current = true;
          return value;
        });
      }, 300),
    [],
  );
  const query = useInfiniteScenesMe({
    limit: MY_SCENES_PAGE_SIZE,
    title: filterValue,
    archived: includeArchived ? undefined : false,
  });
  const items = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );
  const settled = query.isSuccess && !query.isPlaceholderData;
  // A retry after a failed filter shows the previous filter's results as
  // placeholder data; that isn't this filter's data.
  const { failure, retrying, failedAttempts, retry } = useKeptFailure(query, {
    key: JSON.stringify([filterValue, includeArchived]),
    hasData: !!query.data && !query.isPlaceholderData,
  });

  useEffect(() => {
    if (!announceCount.current) return;
    if (query.isError) announceCount.current = false;
    if (settled) {
      announceCount.current = false;
      announce(countMessage(query.data.pages[0]?.count ?? 0));
    }
  }, [settled, query.isError, query.data]);
  useEffect(() => {
    if (query.isFetchingNextPage) announce("Loading more scenes…");
  }, [query.isFetchingNextPage]);

  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
  // Not during any fetch: fetchNextPage cancels a refetch already in flight.
  // An observer's first callback reports the current state, so re-arming when
  // the list changes loads again if the sentinel never left view.
  const canLoadMore =
    query.hasNextPage && !query.isFetchNextPageError && !query.isFetching;
  const { fetchNextPage } = query;
  useEffect(() => {
    if (!canLoadMore || !sentinel) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.at(-1)?.isIntersecting) void fetchNextPage();
      },
      { root: sentinel.closest(`#${SCROLL_ID}`), rootMargin: "0px 0px 50%" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [canLoadMore, fetchNextPage, items.length, sentinel]);

  const handleFilterChange: React.ChangeEventHandler<HTMLInputElement> = (
    e,
  ) => {
    setFilterText(e.target.value);
    debouncedSetFilterValue(e.target.value);
  };
  const handleIncludeArchived = (checked: boolean) => {
    setIncludeArchived(checked);
    announceCount.current = true;
  };

  /** The card that takes focus when `key`'s card goes away: next, else previous. */
  const neighborKey = (key: string): string | null => {
    const i = items.findIndex((item) => item.key === key);
    return (items[i + 1] ?? items[i - 1])?.key ?? null;
  };
  const elementFor = (key: string | null) =>
    (key && cardFor(key)) || filterRef.current;

  const toggleArchived = async (scene: MiniScene) => {
    const archiving = !scene.archived;
    const disappears = archiving && !includeArchived;
    const focusKey = neighborKey(scene.key);
    const failureToast = `Couldn’t ${archiving ? "archive" : "unarchive"} “${titleOf(scene)}”. Try again.`;
    try {
      // Resolves after the list refetches, so a removed card is gone by then.
      await patch.mutateAsync({
        key: scene.key,
        patch: { archived: archiving },
      });
    } catch {
      showToast(failureToast);
      return;
    }
    dismissToast(failureToast);
    announce(`${archiving ? "Archived" : "Unarchived"} ${titleOf(scene)}`);
    if (disappears) elementFor(focusKey)?.focus();
  };

  const chooseDelete = (scene: MiniScene) => {
    deleteFocus.current = { deleted: false, key: scene.key };
    setDeleteTarget(scene);
    setDeleteFailed(false);
    setDeleteOpen(true);
  };
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const scene = deleteTarget;
    const focusKey = neighborKey(scene.key);
    setDeleteFailed(false);
    try {
      await destroy.mutateAsync(scene.key);
    } catch {
      setDeleteFailed(true);
      return;
    }
    deleteFocus.current = { deleted: true, key: focusKey };
    setDeleteOpen(false);
    announce(`Deleted ${titleOf(scene)}`);
    if (scene.key === sceneKey) {
      // The deleted scene's URL must not stay the current entry. (If the
      // dialog was opened by a push, the entry below still holds it.)
      void navigate({
        ...homeLink,
        search: { overlay: "scenes", list: ListType.Me, ...links.carried },
        replace: true,
      });
    }
  };
  const deleteDialogFinalFocus = () => {
    const { deleted, key } = deleteFocus.current;
    if (deleted) return elementFor(key);
    return key ? cardMenuButton(key) : null;
  };

  const renderBody = () => {
    if (failure) {
      return (
        <LoadFailed
          message="Couldn’t load scenes."
          retrying={retrying}
          failedAttempts={failedAttempts}
          retry={retry}
        />
      );
    }
    if (query.isPending) {
      return <LoadingSpinner label="Loading scenes" />;
    }
    if (items.length === 0 && settled) {
      return (
        <div className={styles.message}>
          <p className={styles.hint}>
            {filterValue
              ? `No scenes match “${filterValue}”.`
              : "You haven't saved any scenes yet. Use Save in the header to keep a scene here."}
          </p>
          {includeArchived ? null : (
            <p className={styles.hint}>
              Archived scenes are hidden; check Include archived to see them.
            </p>
          )}
        </div>
      );
    }
    return (
      <>
        <ul role="list" className={styles.grid}>
          {items.map((item) => (
            <SceneCard
              key={item.key}
              link={links.link(item.key)}
              title={titleOf(item)}
              imageUrl={item.imageUrl}
              modifiedDate={item.modifiedDate}
              archived={item.archived}
              current={item.key === sceneKey}
              onCurrentClick={links.onCurrentClick}
              actions={
                <Menu.Root>
                  <Menu.Trigger
                    render={
                      <IconButton
                        size="sm"
                        label={`Actions for ${titleOf(item)}`}
                      >
                        <Icon icon={moreVertical} aria-hidden="true" />
                      </IconButton>
                    }
                  />
                  <Menu.Popup>
                    <Menu.Item
                      icon={
                        <Icon
                          icon={item.archived ? archiveRestore : archiveIcon}
                        />
                      }
                      onClick={() => toggleArchived(item)}
                    >
                      {item.archived ? "Unarchive" : "Archive"}
                    </Menu.Item>
                    <Menu.Item
                      icon={<Icon icon={trash2} />}
                      tone="danger"
                      onClick={() => chooseDelete(item)}
                    >
                      Delete
                    </Menu.Item>
                  </Menu.Popup>
                </Menu.Root>
              }
            />
          ))}
        </ul>
        <div ref={setSentinel} />
        {query.isFetchingNextPage && !query.isFetchNextPageError ? (
          <LoadingSpinner label="Loading more scenes" />
        ) : null}
        {query.isFetchNextPageError ? (
          <div className={styles.more}>
            <RetryButton
              size="sm"
              label="Retry loading more"
              retrying={query.isFetchingNextPage}
              onClick={() => query.fetchNextPage()}
            />
          </div>
        ) : null}
      </>
    );
  };

  return (
    <>
      <div className={styles.filterRow}>
        <TextField
          ref={filterRef}
          className={styles.filterField}
          label="Filter scenes"
          value={filterText}
          onChange={handleFilterChange}
        />
        <Checkbox
          label="Include archived"
          checked={includeArchived}
          onCheckedChange={handleIncludeArchived}
        />
      </div>
      <Drawer.Body id={SCROLL_ID}>{renderBody()}</Drawer.Body>
      <div role="status" aria-live="polite" className={u.visuallyHidden}>
        <span key={status.id}>{status.text}</span>
      </div>
      <DeleteSceneDialog
        open={deleteOpen}
        title={deleteTarget ? titleOf(deleteTarget) : ""}
        deleting={destroy.isPending}
        failed={deleteFailed}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteOpen(false)}
        onClosed={() => setDeleteTarget(null)}
        finalFocus={deleteDialogFinalFocus}
      />
    </>
  );
};

const MyScenes: React.FC = () => {
  const isAuthenticated = useAuthStatus();
  const signIn = useSignInDialog();
  const { open } = useOverlay();
  if (isAuthenticated === "loading") {
    return (
      <Drawer.Body>
        <LoadingSpinner label="Loading scenes" />
      </Drawer.Body>
    );
  }
  if (isAuthenticated !== "authenticated") {
    return (
      <Drawer.Body>
        <div className={styles.message}>
          <p className={styles.hint}>
            Sign in to keep scenes in your account. Changes you don’t save are
            kept in this browser for up to 7 days, in{" "}
            <TextButton
              onClick={() => open("scenes", { list: ListType.Unsaved })}
            >
              Unsaved
            </TextButton>
            .
          </p>
          <Button tone="primary" onClick={() => signIn.open()}>
            Sign in
          </Button>
        </div>
      </Drawer.Body>
    );
  }
  return <MyScenesList />;
};

export default MyScenes;
