import { useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";

const VALID_CATEGORIES = ["all", "general", "skill", "course"];
const VALID_SORTS = ["newest", "upvotes", "unanswered"];

export function useDiscussionParams() {
  const [searchParams, setSearchParams] = useSearchParams();

  const parsed = useMemo(() => {
    const courseId = searchParams.get("courseId") || "";
    const skillId = searchParams.get("skillId") || "";
    let rawCategory = searchParams.get("category") || "all";

    // Auto-infer category if teammate passed courseId or skillId without category
    if (!searchParams.get("category")) {
      if (courseId) rawCategory = "course";
      else if (skillId) rawCategory = "skill";
    }

    const category = VALID_CATEGORIES.includes(rawCategory)
      ? rawCategory
      : "all";

    const rawSort = searchParams.get("sort") || "newest";
    const sort = VALID_SORTS.includes(rawSort) ? rawSort : "newest";

    const tagParam = searchParams.get("tag") || "";
    const tags = tagParam
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const search = searchParams.get("search") || "";
    const compose = searchParams.get("compose") === "true";

    // Sanitize returnTo so only safe internal app paths are allowed
    const rawReturnTo = searchParams.get("returnTo") || "";
    const returnTo =
      rawReturnTo.startsWith("/") && !rawReturnTo.startsWith("//")
        ? rawReturnTo
        : "";

    return {
      category,
      courseId,
      skillId,
      tags,
      tagString: tags.join(","),
      sort,
      search,
      compose,
      returnTo,
    };
  }, [searchParams]);

  const updateParams = useCallback(
    (updater) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          updater(next);
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setCategory = useCallback(
    (newCategory) => {
      updateParams((next) => {
        if (!newCategory || newCategory === "all") {
          next.delete("category");
        } else {
          next.set("category", newCategory);
        }
        if (newCategory !== "course") next.delete("courseId");
        if (newCategory !== "skill") next.delete("skillId");
      });
    },
    [updateParams]
  );

  const setCourseId = useCallback(
    (id) => {
      updateParams((next) => {
        if (id) {
          next.set("category", "course");
          next.set("courseId", id);
          next.delete("skillId");
        } else {
          next.delete("courseId");
        }
      });
    },
    [updateParams]
  );

  const setSkillId = useCallback(
    (id) => {
      updateParams((next) => {
        if (id) {
          next.set("category", "skill");
          next.set("skillId", id);
          next.delete("courseId");
        } else {
          next.delete("skillId");
        }
      });
    },
    [updateParams]
  );

  const toggleTag = useCallback(
    (skillTagId) => {
      updateParams((next) => {
        const current = (next.get("tag") || "")
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean);
        const exists = current.includes(skillTagId);
        const updated = exists
          ? current.filter((t) => t !== skillTagId)
          : [...current, skillTagId];

        if (updated.length > 0) {
          next.set("tag", updated.join(","));
        } else {
          next.delete("tag");
        }
      });
    },
    [updateParams]
  );

  const clearTags = useCallback(() => {
    updateParams((next) => next.delete("tag"));
  }, [updateParams]);

  const setSort = useCallback(
    (newSort) => {
      updateParams((next) => {
        if (!newSort || newSort === "newest") next.delete("sort");
        else next.set("sort", newSort);
      });
    },
    [updateParams]
  );

  const setSearch = useCallback(
    (q) => {
      updateParams((next) => {
        if (q && q.trim()) next.set("search", q.trim());
        else next.delete("search");
      });
    },
    [updateParams]
  );

  // Consumes compose=true once so refreshing does not reopen the modal
  const consumeCompose = useCallback(() => {
    updateParams((next) => next.delete("compose"));
  }, [updateParams]);

  const clearContext = useCallback(() => {
    updateParams((next) => {
      next.delete("category");
      next.delete("courseId");
      next.delete("skillId");
      next.delete("returnTo");
    });
  }, [updateParams]);

  return {
    ...parsed,
    setCategory,
    setCourseId,
    setSkillId,
    toggleTag,
    clearTags,
    setSort,
    setSearch,
    consumeCompose,
    clearContext,
  };
}