/* Vaultwarden web-vault extensions for the pinned upstream release. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else {
    root.VaultwardenEnhancements = api;
    api.start(root);
  }
})(typeof window === "undefined" ? globalThis : window, function () {
  "use strict";

  const structuralPrefix = "vw-ancestor:";
  const dialogs = new Map();
  const encryptedSnapshots = new WeakMap();
  const memberSelectors = new Map();
  const scrollHosts = new Set();
  const cipherRows = new Map();
  let itemDialog;
  let win;
  let scheduled = false;
  let layout;
  let adminListLayout;
  let memberSelectorId = 0;

  function copy(model) {
    return Object.assign(Object.create(Object.getPrototypeOf(model)), model);
  }

  function isDescendant(child, parent) {
    return child.organizationId === parent.organizationId && child.id !== parent.id &&
      child.name.startsWith(parent.name + "/");
  }

  function permission(entry) {
    return { id: entry.id, readOnly: !!entry.readOnly,
      hidePasswords: !!entry.hidePasswords, manage: !!entry.manage };
  }

  function accessDelta(before = [], after = []) {
    const previous = new Map(before.map((e) => [e.id, permission(e)]));
    const next = new Map(after.map((e) => [e.id, permission(e)]));
    return {
      remove: [...previous.keys()].filter((id) => !next.has(id)),
      set: [...next.values()].filter((entry) =>
        JSON.stringify(previous.get(entry.id)) !== JSON.stringify(entry)),
    };
  }

  function applyDelta(entries = [], delta) {
    const access = new Map(entries.map((e) => [e.id, { ...e }]));
    for (const id of delta.remove) access.delete(id);
    for (const entry of delta.set) access.set(entry.id, { ...entry });
    return [...access.values()];
  }

  function changed(delta) { return delta.remove.length > 0 || delta.set.length > 0; }

  function selectionState(selected, ids) {
    const count = ids.filter((id) => selected.has(id)).length;
    return { all: ids.length > 0 && count === ids.length, mixed: count > 0 && count < ids.length };
  }

  function toggleSelection(selected, ids) {
    const status = selectionState(selected, ids);
    const remove = status.all || status.mixed;
    for (const id of ids) {
      if (remove) selected.delete(id);
      else selected.add(id);
    }
  }

  const memberPermissions = {
    view: "查看项目", viewExceptPass: "查看项目，隐藏密码",
    edit: "编辑项目", editExceptPass: "编辑项目，隐藏密码", manage: "管理集合",
  };

  function editableMemberCollection(item) {
    return item.type === 0 && !item.readonly && item.viaGroupName == null && !item.vwStructuralOnly &&
      typeof item.id === "string" && !item.id.startsWith(structuralPrefix);
  }

  function memberCollectionRows(items, query = "") {
    const roots = new Map();
    const search = query.trim().normalize("NFC").toLocaleLowerCase();
    for (const item of items.filter((i) => i.type === 0)) {
      const path = item.listName ?? item.labelName ?? "";
      const parts = path.split("/");
      let children = roots;
      let node;
      for (let depth = 0; depth < parts.length; depth++) {
        const name = parts[depth];
        if (!children.has(name)) {
          children.set(name, { name, path: parts.slice(0, depth + 1).join("/"),
            depth, children: new Map(), items: [], inherited: [], ids: [] });
        }
        node = children.get(name);
        if (editableMemberCollection(item) && path.normalize("NFC").toLocaleLowerCase().includes(search)) {
          node.ids.push(item.id);
        }
        children = node.children;
      }
      if (item.viaGroupName != null) node.inherited.push(item);
      else node.items.push(item);
    }
    const rows = [];
    function visit(nodes) {
      for (const node of [...nodes.values()].sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))) {
        const matched = node.path.normalize("NFC").toLocaleLowerCase().includes(search);
        // Keep matching readonly rows and their ancestors without making them write targets.
        const children = [];
        const previous = rows.length;
        for (const item of node.items.length ? node.items : [undefined]) {
          children.push({ ...node, item, matched, primary: children.length === 0,
            duplicate: node.items.length > 1 });
        }
        rows.push(...children);
        visit(node.children);
        if (search && !matched && rows.length === previous + children.length) rows.splice(previous);
      }
    }
    visit(roots);
    return rows;
  }

  function planMemberCollectionAccess(items, values, ids, mode) {
    if (mode !== null && !Object.hasOwn(memberPermissions, mode)) {
      throw new Error("不支持的集合权限级别。");
    }
    const selected = new Set(ids);
    if (!selected.size) throw new Error("请先选择要调整的集合。");
    const allowed = new Set(items.filter(editableMemberCollection).map((i) => i.id));
    if ([...selected].some((id) => !allowed.has(id))) {
      throw new Error("部分集合不存在或无修改权限，请重新选择。");
    }
    const next = values.filter((v) => v.type !== 0 || !selected.has(v.id)).map((v) => ({ ...v }));
    if (mode !== null) {
      for (const id of selected) next.push({ id, type: 0, permission: mode });
    }
    return next;
  }

  function applyMemberCollectionAccess(component, ids, mode) {
    if (component.disabled() || component.permissionMode() !== "edit") {
      throw new Error("当前集合权限为只读，无法修改。");
    }
    const notify = component.notifyOnChange();
    if (!notify) throw new Error("集合权限尚未加载完成，请稍后重试。");
    const next = planMemberCollectionAccess(component.selectionList.allItems,
      component.selectionList.formArray.getRawValue(), ids, mode);
    // Reuse the upstream CVA: disabled group-derived rows stay out of the submitted direct grants.
    component.writeValue(next);
    const array = component.selectionList.formArray;
    notify(array.disabled ? [] : array.value);
    component.handleBlur();
  }

  function registerMemberCollectionSelector(component, host) {
    if (memberSelectors.has(component) || host.getAttribute("formcontrolname") !== "access") return;
    const state = { component, host, selected: new Set(), collapsed: new Set(), query: "" };
    memberSelectors.set(component, state);
    state.subscription = component.selectionList.formArray.valueChanges.subscribe(schedule);
    if (win) {
      state.observer = new win.MutationObserver(schedule);
      state.observer.observe(host.closest("form") ?? host, {
        attributes: true, subtree: true, attributeFilter: ["disabled", "aria-busy"],
      });
    }
    schedule();
  }

  function unregisterMemberCollectionSelector(component) {
    const state = memberSelectors.get(component);
    state?.subscription.unsubscribe();
    state?.observer?.disconnect();
    state?.panel?.remove();
    state?.host.classList.remove("vw-member-collections");
    memberSelectors.delete(component);
  }

  function revocationCandidates(collections, selectedIds, subjects = []) {
    const selected = new Set(selectedIds);
    const candidates = new Map();
    for (const collection of collections.filter((c) => selected.has(c.id))) {
      for (const [dimension, type, title] of [["users", 2, "成员"], ["groups", 1, "群组"]]) {
        for (const grant of collection[dimension] || []) {
          const key = dimension + ":" + grant.id;
          const subject = subjects.find((s) => s.type === type && s.id === grant.id);
          const name = subject?.listName || subject?.labelName || grant.id;
          candidates.set(key, { key, dimension, id: grant.id, label: title + "：" + name });
        }
      }
    }
    return [...candidates.values()].sort((a, b) => a.label.localeCompare(b.label, "zh-CN"));
  }

  function collectionPathKey(name) {
    return name.split("/").map((part) => part.trim().normalize("NFC")).join("/");
  }

  function collectionPathError(edited, collections, original) {
    // Existing ambiguous names must not prevent unrelated permission edits.
    if (original && original.name === edited.name &&
        original.organizationId === edited.organizationId) return null;
    const parts = typeof edited.name === "string" ? edited.name.split("/") : [];
    if (!parts.length || parts.some((part) => !part.trim())) {
      return "集合名称的每一级都不能为空或仅包含空格。";
    }
    const name = parts[parts.length - 1];
    if (name !== name.trim()) return "集合名称首尾不能包含空格，请去除后重试。";
    const key = collectionPathKey(edited.name);
    if (collections.some((c) => !c.vwStructuralOnly && c.id !== original?.id &&
        c.organizationId === edited.organizationId && collectionPathKey(c.name) === key)) {
      return "当前位置已有同名集合，请更换名称或上级集合。";
    }
    return null;
  }

  function ordinaryCollection(collection) {
    return !collection.vwStructuralOnly && !collection.externalId?.startsWith("vaultwarden:item-access:");
  }

  function rememberCollectionSnapshot(views, encrypted) {
    const sorted = encrypted.filter(ordinaryCollection).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    encryptedSnapshots.set(views, sorted.map((c) => `${c.id}\0${c.name}\0`).join(""));
    return views;
  }

  async function hierarchyRevision(collections) {
    // The upstream service returns [] directly when the organization has no collections.
    const snapshot = collections.length ? encryptedSnapshots.get(collections) : "";
    if (snapshot === undefined) throw new Error("缺少集合层级快照，请刷新页面再试。");
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(snapshot));
    return [...new Uint8Array(digest)].map((v) => v.toString(16).padStart(2, "0")).join("");
  }

  // A path can have structural segments for which no collection exists. Link each real
  // collection to the nearest real ancestor within the same organization.
  function collectionHierarchy(collections, organizationId) {
    const nodes = collections.filter((c) => c.organizationId === organizationId && ordinaryCollection(c));
    const byPath = new Map();
    for (const node of nodes) {
      const matches = byPath.get(node.name) || [];
      matches.push(node);
      byPath.set(node.name, matches);
    }
    function parentId(node) {
      let path = node.name;
      while (path.includes("/")) {
        path = path.slice(0, path.lastIndexOf("/"));
        const matches = byPath.get(path);
        if (matches?.length > 1) throw new Error("上级集合路径重名，无法确认子集合归属。");
        if (matches) return matches[0].id;
      }
      return null;
    }
    return { nodes, parentId };
  }

  function descendantEdges(root, tree) {
    return tree.nodes.filter((c) => c.id === root.id || isDescendant(c, root))
      .map((c) => ({ id: c.id, parentId: tree.parentId(c) }));
  }

  function planCollectionUpdate(original, edited, collections, selectedIds, organization, revoke = {}) {
    if (!original || original.vwStructuralOnly || edited.id !== original.id ||
        edited.organizationId !== original.organizationId) {
      throw new Error("无法更新此集合，请刷新页面后重试。");
    }
    const descendants = collections.filter((c) => isDescendant(c, original));
    const renamed = original.name !== edited.name;
    if (renamed && organization?.canViewAllCollections === false) {
      throw new Error("无法确认不可见子集合的结构，请由可查看组织全部集合的管理员修改名称或上级集合。");
    }
    if (renamed && !original.canEditName(organization)) {
      throw new Error("此集合的名称不可修改。");
    }
    const pathError = collectionPathError(edited, collections, original);
    if (pathError) throw new Error(pathError);
    if (renamed && edited.name.startsWith(original.name + "/")) {
      throw new Error("不能将集合移动到它自己的子集合中。");
    }
    if (renamed && collections.some((c) => c.id !== original.id &&
        c.organizationId === original.organizationId && c.name === original.name)) {
      throw new Error("存在重名的集合路径，请先消除重名后再修改结构。");
    }
    const users = accessDelta(original.users, edited.users);
    const groups = accessDelta(original.groups, edited.groups);
    const selected = new Set(selectedIds);
    if ([...selected].some((id) => !descendants.some((c) => c.id === id))) {
      throw new Error("选中的子集合已发生变化，请重新打开编辑窗口。");
    }
    if (!selected.size && ((revoke.users?.length || 0) + (revoke.groups?.length || 0))) {
      throw new Error("请勾选要撤销授权的子集合，或取消已安排的撤销操作。");
    }
    function descendantDelta(delta, ids = []) {
      const remove = new Set([...delta.remove, ...ids]);
      return { remove: [...remove], set: delta.set.filter((grant) => !remove.has(grant.id)) };
    }
    const descendantUsers = descendantDelta(users, revoke.users);
    const descendantGroups = descendantDelta(groups, revoke.groups);
    const updates = [{ model: copy(edited), usersChanged: changed(users), groupsChanged: changed(groups) }];
    for (const child of descendants) {
      const accessChanged = selected.has(child.id) && (changed(descendantUsers) || changed(descendantGroups));
      if (!renamed && !accessChanged) continue;
      if (child.vwStructuralOnly || !child.canEdit(organization) ||
          (renamed && !child.canEditName(organization))) {
        throw new Error("部分子集合没有修改权限，无法保存。请联系管理员调整权限。");
      }
      const model = copy(child);
      if (renamed) model.name = edited.name + child.name.slice(original.name.length);
      if (accessChanged) {
        model.users = applyDelta(child.users, descendantUsers);
        model.groups = applyDelta(child.groups, descendantGroups);
      }
      updates.push({ model, usersChanged: accessChanged && changed(descendantUsers),
        groupsChanged: accessChanged && changed(descendantGroups) });
    }
    if (renamed) {
      const affected = new Set(updates.map((u) => u.model.id));
      const occupied = new Set(collections.filter((c) =>
        c.organizationId === original.organizationId && !affected.has(c.id))
        .map((c) => collectionPathKey(c.name)));
      const planned = new Set();
      for (const { model } of updates) {
        const key = collectionPathKey(model.name);
        if (occupied.has(key) || planned.has(key)) {
          throw new Error("目标位置已有同名集合，请更换名称或上级集合。");
        }
        planned.add(key);
      }
    }
    return updates;
  }

  // Missing ancestors carry no data access and never enter the encrypted collection store.
  function structuralCollection(source, path, name) {
    const node = copy(source);
    Object.assign(node, {
      id: structuralPrefix + encodeURIComponent(source.organizationId) + ":" + encodeURIComponent(path),
      fullName: path, name, defaultUserCollectionEmail: undefined,
      assigned: false, manage: false, readOnly: true, hidePasswords: true,
      unmanaged: false, users: [], groups: [], externalId: undefined, hideOptions: true, vwStructuralOnly: true,
    });
    for (const method of ["canEdit", "canEditName", "canDelete", "canViewCollectionInfo",
      "canEditItems", "canEditUserAccess", "canEditGroupAccess"]) node[method] = () => false;
    node.encrypt = node.toSdkCollectionView = () => { throw new Error("结构节点不可保存。"); };
    return node;
  }

  function nestedCollectionTraverse(tree, index, parts, model, parent, delimiter, makeNode) {
    let branch = tree;
    let ancestor = parent;
    for (let depth = index; depth < parts.length; depth++) {
      const path = parts.slice(0, depth + 1).join(delimiter);
      const name = parts[depth];
      const last = depth === parts.length - 1;
      let found = branch.find((n) => n.node.organizationId === model.organizationId &&
        (n.node.fullName === path || n.node.name === name));
      if (last) {
        if (found?.node.vwStructuralOnly) {
          model.fullName = path;
          model.name = name;
          found.node = model;
        } else {
          model.fullName = path;
          branch.push(makeNode(model, ancestor, name));
        }
        return;
      }
      if (!found) {
        found = makeNode(structuralCollection(model, path, name), ancestor, name);
        branch.push(found);
      }
      ancestor = found;
      branch = found.children;
    }
  }

  function navigationKey(hash) {
    const [path, query = ""] = hash.split("?");
    const params = new URLSearchParams(query);
    return path + "?" + ["collectionId", "sharedFolderId", "folderId", "organizationId",
      "vaultId", "type", "search"].map((key) => key + "=" + (params.get(key) || "")).join("&");
  }

  function adminListKey(hash) {
    return hash.split("?")[0];
  }

  function searchInputs(document = win?.document) {
    // Safari renders bit-search as type=text.
    const selector = 'app-vault-filter bit-search input[name="searchText"],' +
      'app-organization-vault-filter bit-search input[name="searchText"],' +
      'app-header bit-search input[name="searchText"]';
    if (typeof document?.querySelectorAll === "function") {
      return [...document.querySelectorAll(selector)];
    }
    const input = document?.querySelector?.('app-vault-filter input[type="search"]');
    return input ? [input] : [];
  }

  function searchMatchesInput(value, document = win?.document) {
    const input = searchInputs(document)[0];
    return !!input && input.value === (value ?? "");
  }

  function collectionModel(node) { return node?.node ?? node; }
  function collectionChildren(node) { return Array.isArray(node?.children) ? node.children : []; }
  function collectionPath(model) {
    if (model?.decryptionFailure) return undefined;
    const path = model?.fullName ?? model?.name;
    return typeof path === "string" ? path.replace(/^\/+|\/+$/g, "") : undefined;
  }

  function vaultQuery(text) {
    const query = typeof text === "string" ? text.trim() : "";
    return { text: query, active: query.length > 0, advanced: query.startsWith(">") && query.length > 1 };
  }

  function searchTerms(text) {
    return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).filter(Boolean);
  }

  function collectionNodes(tree) {
    const nodes = [];
    const pending = [...(tree ?? [])].reverse();
    while (pending.length) {
      const node = pending.pop();
      if (collectionModel(node)) nodes.push(node);
      pending.push(...collectionChildren(node).slice().reverse());
    }
    return nodes;
  }

  function allCollectionsSelected(id) { return id === "all" || id === "AllCollections"; }

  function collectionSearchFilter(filter, collectionTree, makeFilter, excludeSelected = false) {
    if (allCollectionsSelected(filter.collectionId)) {
      const otherFilters = makeFilter({ ...filter, collectionId: undefined });
      return (cipher) => !!cipher.organizationId && otherFilters(cipher);
    }
    if (filter.collectionId === undefined || filter.collectionId === "unassigned") {
      return makeFilter(filter);
    }

    const collections = collectionNodes(collectionTree).map(collectionModel);
    const matches = collections.filter((c) => c.id === filter.collectionId);
    // A missing/revoked selection must never fall back to searching the entire vault.
    if (matches.length !== 1 || !matches[0].organizationId) return () => false;
    const selected = matches[0];
    const path = collectionPath(selected);
    const ids = new Set(collections.filter((c) =>
      !c.vwStructuralOnly && typeof c.id === "string" && !c.id.startsWith(structuralPrefix) &&
      c.organizationId === selected.organizationId &&
      ((!excludeSelected && c.id === selected.id) || (typeof path === "string" && path.length > 0 &&
        collectionPath(c)?.startsWith(path + "/")))).map((c) => c.id));
    const otherFilters = makeFilter({ ...filter, collectionId: undefined });
    return (cipher) => cipher.organizationId === selected.organizationId &&
      Array.isArray(cipher.collectionIds) && cipher.collectionIds.some((id) => ids.has(id)) &&
      otherFilters(cipher);
  }

  function searchVaultCollections(tree, filter, text, admin = false) {
    const query = vaultQuery(text);
    if (filter.organizationId === "unassigned" || filter.collectionId === "unassigned" ||
        filter.folderId !== undefined ||
        (filter.type !== undefined && filter.type !== "all") || query.advanced) return [];
    if (!query.active && admin && filter.collectionId === undefined && filter.type !== undefined) return [];
    if (!query.active && filter.collectionId === undefined && !admin) return [];
    const nodes = collectionNodes(tree);
    let scope = nodes;
    if (filter.collectionId !== undefined && !allCollectionsSelected(filter.collectionId)) {
      const matches = nodes.filter((node) => collectionModel(node).id === filter.collectionId);
      if (matches.length !== 1) return [];
      scope = query.active ? collectionNodes(collectionChildren(matches[0])) : collectionChildren(matches[0]);
      scope = scope.filter((node) =>
        collectionModel(node).organizationId === collectionModel(matches[0]).organizationId);
    } else if (!query.active) {
      scope = tree ?? [];
    }
    const terms = searchTerms(query.text);
    const seen = new Set();
    return scope.map(collectionModel).filter((model) => {
      if (!model.organizationId || model.id === "unassigned" ||
          (filter.organizationId !== undefined && model.organizationId !== filter.organizationId)) return false;
      if (query.active) {
        const path = collectionPath(model);
        if (path === undefined || !terms.every((term) =>
          searchTerms(path + " " + model.id).join(" ").includes(term))) return false;
      }
      const key = model.organizationId + ":" + model.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map((model) => {
      if (!query.active) return model;
      // Full paths disambiguate identical leaf names without mutating the decrypted tree.
      const result = copy(model);
      result.name = collectionPath(model);
      return result;
    });
  }

  async function searchAuthorizedCiphers(service, userId, organizationId, all, filter, text,
    collections, makeFilter, restricted = false) {
    const query = vaultQuery(text);
    if (!query.active) return restricted ? [] : all.filter(makeFilter(filter));
    if (restricted && (filter.collectionId === undefined ||
        allCollectionsSelected(filter.collectionId) || filter.collectionId === "unassigned")) return [];
    const predicate = collectionSearchFilter(filter, collections, makeFilter, restricted);
    // Advanced indexes are cached per account/org: always pass the complete authorized snapshot.
    const candidates = new Set(all);
    const results = query.advanced
      ? await service.searchCiphers(userId, organizationId, query.text, all)
      : service.searchCiphersBasic(all, query.text);
    const seen = new Set();
    return results.filter((cipher) => {
      if (!candidates.has(cipher) || !predicate(cipher) || seen.has(cipher.id)) return false;
      seen.add(cipher.id);
      return true;
    });
  }

  async function searchVaultCiphers(component, userId, ciphers, filter, text, collectionTree,
    makeFilter, firstValueFrom) {
    const failed = await firstValueFrom(component.cipherService.failedToDecryptCiphers$(userId)) ?? [];
    const all = [...failed, ...ciphers];
    return searchAuthorizedCiphers(component.searchService, userId, null, all, filter, text,
      collectionTree, makeFilter);
  }

  async function searchOrganizationVaultCiphers(component, userId, organizationId, ciphers,
    filter, text, collections, restricted, makeFilter) {
    if (!userId || !organizationId || filter.organizationId !== organizationId) return [];
    if (!vaultQuery(text).active && filter.collectionId === undefined && filter.type === undefined) return [];
    const all = (ciphers ?? []).filter((cipher) => cipher.organizationId === organizationId);
    return searchAuthorizedCiphers(component.searchService, userId, organizationId, all, filter,
      text, collections, makeFilter, restricted);
  }

  function vaultSearchPresentation(hash, title, searchText) {
    const [path, query = ""] = hash.split("?");
    const params = new URLSearchParams(query);
    if (typeof searchText === "string") {
      if (vaultQuery(searchText).active) params.set("search", searchText);
      else params.delete("search");
    }
    const collectionId = params.get("sharedFolderId") ?? params.get("collectionId");
    const org = params.get("organizationId") ?? params.get("vaultId");
    const admin = /^#\/organizations\/[^/]+\/vault(?:\/|$)/.test(path);
    const types = { all: "所有项目", favorites: "收藏夹", login: "登录", card: "支付卡",
      identity: "身份", note: "安全笔记", sshKey: "SSH 密钥", bankAccount: "银行账户",
      driversLicense: "驾照", passport: "护照", trash: "回收站", archive: "归档" };
    const selectedType = types[params.get("type")];
    let scope = title || (admin ? "当前组织" : "所有密码库");
    if (collectionId === "unassigned") scope += " · 未分配集合";
    else if (allCollectionsSelected(collectionId)) scope += " · 所有集合";
    else if (collectionId) scope += "（含子集合）";
    else if (org === "unassigned") scope = "我的密码库";
    if (selectedType && selectedType !== title) scope += " · " + selectedType;
    const reset = new URLSearchParams();
    if (params.has("search")) reset.set("search", params.get("search"));
    // Do not turn a trash/archive query into an active-vault query, or cross an admin org boundary.
    if (["trash", "archive"].includes(params.get("type"))) reset.set("type", params.get("type"));
    else if (admin) reset.set("type", "all");
    const href = path + (reset.size ? "?" + reset : "");
    const scoped = !!collectionId || !!org || params.has("folderId") ||
      (!!selectedType && !["all", "trash", "archive"].includes(params.get("type")));
    return { scope: "范围：" + scope, href, expanded: scoped,
      expandLabel: admin ? "搜索整个组织" : "搜索全部密码库",
      hint: vaultQuery(params.get("search")).advanced
        ? "高级搜索仅匹配项目字段，仍遵循当前范围和访问权限。"
        : "输入即搜索项目和集合名称，仅显示有权访问的内容。" };
  }

  function renderVaultSearch() {
    const vault = win.document.querySelector("main#main-content app-vault, main#main-content app-org-vault");
    if (!vault) return;
    const header = vault.querySelector("app-vault-header, app-org-vault-header");
    const crumbs = [...(header?.querySelectorAll('a[href^="#"]') ?? [])]
      .filter((link) => !link.classList.contains("vw-vault-search-expand"))
      .map((link) => link.textContent.trim().replace(/\s+/g, " "));
    const heading = header?.querySelector("h1")?.textContent.trim().replace(/\s+/g, " ");
    const title = [...crumbs, heading].filter(Boolean).join(" / ");
    for (const input of searchInputs()) {
      if (!vault.contains(input)) continue;
      const host = input.closest("bit-search");
      if (!host) continue;
      host.classList.add("vw-unified-search");
      const presentation = vaultSearchPresentation(win.location.hash, title, input.value);
      let panel = host.querySelector(".vw-vault-search-context");
      if (!panel) {
        panel = element("div", "vw-vault-search-context");
        const scope = element("p", "vw-vault-search-scope");
        const hint = element("p", "vw-vault-search-hint");
        const expand = element("a", "vw-vault-search-expand");
        expand.addEventListener("click", () => {
          expand.setAttribute("href", vaultSearchPresentation(win.location.hash, title, input.value).href);
        });
        panel.append(scope, hint, expand);
        host.append(panel);
        scope.id = input.id + "-vw-scope";
        hint.id = input.id + "-vw-help";
        const describedBy = new Set((input.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean));
        describedBy.add(scope.id);
        describedBy.add(hint.id);
        input.setAttribute("aria-describedby", [...describedBy].join(" "));
      }
      const [scope, hint, expand] = panel.children;
      if (scope.textContent !== presentation.scope) scope.textContent = presentation.scope;
      if (scope.getAttribute("title") !== presentation.scope) scope.setAttribute("title", presentation.scope);
      if (hint.textContent !== presentation.hint) hint.textContent = presentation.hint;
      if (expand.textContent !== presentation.expandLabel) expand.textContent = presentation.expandLabel;
      if (expand.getAttribute("href") !== presentation.href) expand.setAttribute("href", presentation.href);
      expand.hidden = !presentation.expanded;
      if (input.getAttribute("aria-label") !== "搜索密码库") input.setAttribute("aria-label", "搜索密码库");
    }
  }

  function descendantRows(original, descendants) {
    const rows = new Map();
    const duplicates = [];
    for (const child of descendants) {
      const parts = child.name.slice(original.name.length + 1).split("/");
      for (let depth = 0; depth < parts.length; depth++) {
        const relative = parts.slice(0, depth + 1).join("/");
        const path = original.name + "/" + relative;
        let row = rows.get(path);
        if (!row) {
          row = { path, relative, depth, name: parts[depth], child: undefined };
          rows.set(path, row);
        }
        if (depth === parts.length - 1) {
          if (row.child) duplicates.push({ ...row, child });
          else row.child = child;
        }
      }
    }
    return [...rows.values(), ...duplicates].sort((a, b) => a.path.localeCompare(b.path, "zh-CN"));
  }

  function registerScrollHost(host) { scrollHosts.add(host); schedule(); }
  function restoreScrollHost(host) {
    if (host.vwScrollRef && host.service.scrollableRef() === host.vwScrollRef) {
      host.service.scrollableRef.set(host.ref);
    }
    host.vwScrollRef = undefined;
    host.vwScrollScope = undefined;
  }

  function setScrollHost(host, nativeElement, scope) {
    if (host.vwScrollRef?.nativeElement === nativeElement &&
        host.vwScrollScope === scope) return;
    restoreScrollHost(host);
    host.vwScrollRef = { nativeElement };
    host.vwScrollScope = scope;
    host.service.scrollableRef.set(host.vwScrollRef);
    win.requestAnimationFrame(() => win.dispatchEvent(new Event("resize")));
  }

  function unregisterScrollHost(host) {
    restoreScrollHost(host);
    scrollHosts.delete(host);
  }

  function updateFilterStickyOffset(filters) {
    const header = filters.querySelector(
      'app-vault-filter [data-testid="filters-header"],' +
      'app-organization-vault-filter [data-testid="filters-header"]');
    if (!header) {
      filters.style.removeProperty("--vw-filter-header-height");
      return;
    }
    const height = Math.ceil(header.getBoundingClientRect().height);
    if (height > 0) filters.style.setProperty("--vw-filter-header-height", `${height}px`);
  }

  function updateLayout() {
    const vault = win.document.querySelector(
      "main#main-content app-vault, main#main-content app-org-vault");
    const row = vault && [...vault.children].find((e) => e.classList.contains("tw-flex-row"));
    if (!row || row.children.length !== 2) {
      if (layout) {
        layout.main.classList.remove("vw-vault-layout");
        layout = undefined;
      }
      for (const host of scrollHosts) {
        if (host.vwScrollScope === "vault") restoreScrollHost(host);
      }
      return;
    }
    const main = vault.closest("main");
    const [filters, results] = row.children;
    updateFilterStickyOffset(filters);
    if (!layout || layout.results !== results) {
      main.classList.add("vw-vault-layout");
      vault.classList.add("vw-vault");
      row.classList.add("vw-vault-panes");
      filters.classList.add("vw-filter-pane");
      results.classList.add("vw-results-pane");
      for (const [pane, label] of [[filters, "密码库筛选"], [results, "密码库列表"]]) {
        pane.setAttribute("role", "region");
        pane.setAttribute("aria-label", label);
        pane.setAttribute("tabindex", "0");
      }
      main.scrollTop = 0;
      layout = { main, filters, results, key: undefined };
    }
    for (const host of scrollHosts) {
      if (host.ref.nativeElement === main) setScrollHost(host, results, "vault");
    }
    const key = navigationKey(win.location.hash);
    if (layout.key !== key) {
      layout.key = key;
      results.scrollTop = 0;
      results.dispatchEvent(new Event("scroll"));
    }
  }

  function clearSearchInputs(main) {
    for (const input of searchInputs(main.ownerDocument)) {
      if (!main.contains(input) || !input.value) continue;
      input.value = "";
      input.dispatchEvent(new win.Event("input", { bubbles: true }));
    }
  }

  function updateAdminListLayout() {
    const main = win.document.querySelector("main#main-content");
    const header = main && !main.querySelector("app-vault, app-org-vault") &&
      [...main.querySelectorAll("app-header")].find((node) => node.querySelector("bit-search"));
    const page = header?.parentElement;
    const isList = page && (page.querySelector("cdk-virtual-scroll-viewport[bitScrollLayout]") ||
      /#\/organizations\/[^/]+\/(?:members|groups)(?:[/?]|$)/.test(win.location.hash));
    if (!isList || !win.location.hash.includes("/organizations/")) {
      if (adminListLayout) {
        adminListLayout.main.classList.remove("vw-admin-list-page");
        adminListLayout.page.classList.remove("vw-admin-list-content");
        adminListLayout.header.classList.remove("vw-admin-list-header");
        adminListLayout.controls.forEach((control) =>
          control.classList.remove("vw-admin-list-controls"));
        adminListLayout = undefined;
      }
      return;
    }

    const controls = [...page.children].filter((child) =>
      child !== header && (child.matches("bit-toggle-group") || child.querySelector("bit-toggle-group")));
    main.classList.add("vw-admin-list-page");
    page.classList.add("vw-admin-list-content");
    header.classList.add("vw-admin-list-header");
    controls.forEach((control) => control.classList.add("vw-admin-list-controls"));
    const height = Math.ceil(header.getBoundingClientRect().height);
    if (height > 0) main.style.setProperty("--vw-admin-header-height", `${height}px`);
    const routeKey = adminListKey(win.location.hash);
    if (adminListLayout?.page === page && adminListLayout.key !== routeKey) {
      clearSearchInputs(main);
      main.scrollTop = 0;
      main.dispatchEvent(new win.Event("scroll"));
    }
    adminListLayout = { main, page, header, controls, key: routeKey };
  }

  function element(tag, className, text) {
    const node = win.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function memberSelectorBusy(state) {
    const form = state.host.closest("form");
    return state.component.disabled() || state.component.permissionMode() !== "edit" ||
      !!form && [...form.querySelectorAll("button")].some((b) => b.type === "submit" && b.disabled);
  }

  function memberPermissionSelect(label, includeNone = false) {
    const select = element("select", "vw-member-permission");
    select.setAttribute("aria-label", label);
    for (const [value, title] of [
      ...(includeNone ? [["", "未直接授权"]] : []), ...Object.entries(memberPermissions),
    ]) {
      const option = element("option", "", title);
      option.value = value;
      select.append(option);
    }
    return select;
  }

  function memberCollectionAction(state, ids, mode) {
    if (memberSelectorBusy(state)) return;
    try {
      applyMemberCollectionAccess(state.component, ids, mode);
      state.status.textContent = mode === null ?
        `已暂存 ${ids.length} 项直接授权移除，点击底部“保存”生效。` :
        `已暂存 ${ids.length} 项“${memberPermissions[mode]}”，点击底部“保存”生效。`;
      state.status.setAttribute("role", "status");
    } catch (error) {
      state.status.textContent = error.message || "无法调整集合权限，请重新打开窗口。";
      state.status.setAttribute("role", "alert");
    }
    schedule();
  }

  function createMemberCollectionPanel(state) {
    const panel = element("fieldset", "vw-member-collection-panel");
    panel.append(element("legend", "", "按层级管理集合权限"),
      element("p", "vw-access-hint",
        "勾选用于批量操作，已有授权见每行权限；最后点击底部“保存”生效。群组及组织权限不变。"));
    const searchLabel = element("label", "vw-member-collection-search", "搜索集合（含完整路径）");
    const search = element("input", "vw-item-search");
    search.type = "search";
    search.placeholder = "输入集合名称或路径";
    search.id = `vw-member-collection-search-${++memberSelectorId}`;
    searchLabel.htmlFor = search.id;
    search.addEventListener("input", () => {
      state.query = search.value;
      state.selected.clear();
      schedule();
    });
    searchLabel.append(search);
    panel.append(searchLabel, element("p", "vw-access-hint",
      "筛选仅操作匹配项；换词清空选择，保留暂存修改。"));
    const controls = element("div", "vw-access-controls");
    const toggle = element("button", "vw-access-button", "全选集合");
    toggle.type = "button";
    toggle.addEventListener("click", () => { toggleSelection(state.selected, state.ids); schedule(); });
    const fold = element("button", "vw-access-button", "折叠全部");
    fold.type = "button";
    fold.addEventListener("click", () => {
      if (state.collapsed.size) state.collapsed.clear();
      else for (const row of state.rows.filter((r) => r.children.size)) state.collapsed.add(row.path);
      schedule();
    });
    const count = element("span", "vw-access-count");
    count.setAttribute("aria-live", "polite");
    controls.append(toggle, fold, count);
    const actions = element("div", "vw-member-bulk-actions");
    const permissionLabel = element("label", "", "批量权限");
    const permission = memberPermissionSelect("批量设置集合权限");
    permission.value = "view";
    permissionLabel.append(permission);
    const apply = element("button", "vw-member-apply", "应用到所选集合");
    apply.type = "button";
    apply.addEventListener("click", () => memberCollectionAction(state, [...state.selected], permission.value));
    const remove = element("button", "vw-access-button", "移除所选直接授权");
    remove.type = "button";
    remove.addEventListener("click", () => memberCollectionAction(state, [...state.selected], null));
    actions.append(permissionLabel, apply, remove);
    const status = element("p", "vw-member-selection-status vw-access-hint",
      "取消选择不会撤销暂存修改；关闭窗口可放弃。");
    status.setAttribute("role", "status");
    const tree = element("div", "vw-member-collection-tree");
    tree.setAttribute("role", "group");
    tree.setAttribute("aria-label", "成员集合权限树");
    const empty = element("p", "vw-access-hint", "没有匹配的集合。");
    panel.append(controls, actions, status, tree, empty);
    Object.assign(state, { panel, search, toggle, fold, count, permission, apply, remove, tree, empty, status });
    state.host.append(panel);
    state.host.classList.add("vw-member-collections");
  }

  function renderMemberCollectionSelector(state) {
    if (!state.host.isConnected || !state.host.closest("app-edit-member-dialog")) return;
    if (!state.panel) createMemberCollectionPanel(state);
    const items = state.component.selectionList.allItems;
    const key = JSON.stringify([state.query, items.map((i) => [i.id, i.type, i.listName, i.labelName,
      i.readonly, i.readonlyPermission, i.viaGroupName, i.vwStructuralOnly])]);
    if (state.treeKey !== key) {
      state.treeKey = key;
      state.rows = memberCollectionRows(items, state.query);
      state.ids = [...new Set(state.rows.flatMap((r) => r.ids))];
      const allowed = new Set(state.ids);
      state.selected = new Set([...state.selected].filter((id) => allowed.has(id)));
      state.views = [];
      const nodes = [];
      for (const row of state.rows) {
        const node = element("div", "vw-member-collection-row");
        node.style.setProperty("--vw-depth", Math.min(row.depth, 12));
        const heading = element("div", "vw-member-collection-name");
        const check = element("input");
        check.type = "checkbox";
        check.setAttribute("aria-label", `选择集合 ${row.path}${row.duplicate && row.item ? ` [${row.item.id}]` : ""}`);
        check.addEventListener("change", () => {
          if (!row.item) return;
          if (check.checked) state.selected.add(row.item.id);
          else state.selected.delete(row.item.id);
          schedule();
        });
        const fold = element("button", "vw-member-expand");
        fold.type = "button";
        fold.addEventListener("click", () => {
          if (state.collapsed.has(row.path)) state.collapsed.delete(row.path);
          else state.collapsed.add(row.path);
          schedule();
        });
        const name = element("span", "", row.name || "（空名称）");
        name.title = row.path;
        heading.append(check, fold, name);
        if (row.duplicate && row.item) heading.append(element("small", "vw-access-hint", `[${row.item.id.slice(0, 8)}]`));
        if (!row.item) heading.append(element("small", "vw-access-hint", row.inherited.length ? "群组授权" : "上级结构"));
        node.append(heading);
        let select;
        if (row.item && editableMemberCollection(row.item)) {
          select = memberPermissionSelect(`${row.path}${row.duplicate ? ` [${row.item.id}]` : ""} 的直接权限`, true);
          select.addEventListener("change", () => memberCollectionAction(state, [row.item.id], select.value || null));
          node.append(select);
        } else {
          node.append(element("span", "vw-member-readonly vw-access-hint", row.item ?
            (memberPermissions[row.item.readonlyPermission] || "不可修改") : "无直接授权"));
        }
        let branch;
        if (row.primary && (row.children.size || row.duplicate)) {
          branch = element("button", "vw-access-button", "全选分支");
          branch.type = "button";
          branch.addEventListener("click", () => { toggleSelection(state.selected, row.ids); schedule(); });
          node.append(branch);
        }
        if (row.primary && row.inherited.length) {
          const inherited = element("div", "vw-member-inherited vw-access-hint");
          for (const grant of row.inherited) inherited.append(element("span", "",
            `群组 ${grant.viaGroupName}：${memberPermissions[grant.readonlyPermission] || "已有权限"}`));
          node.append(inherited);
        }
        state.views.push({ row, node, check, fold, select, branch });
        nodes.push(node);
      }
      state.tree.replaceChildren(...nodes);
    }
    const busy = memberSelectorBusy(state);
    const setDisabled = (control, disabled) => { if (control.disabled !== disabled) control.disabled = disabled; };
    const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    const values = new Map(state.component.selectionList.formArray.getRawValue()
      .filter((v) => v.type === 0).map((v) => [v.id, v.permission]));
    const scope = selectionState(state.selected, state.ids);
    setText(state.toggle, scope.all || scope.mixed ? "取消选择" : state.query.trim() ? "全选筛选结果" : "全选集合");
    if (state.toggle.getAttribute("aria-pressed") !== String(scope.all || scope.mixed)) {
      state.toggle.setAttribute("aria-pressed", String(scope.all || scope.mixed));
    }
    setText(state.fold, state.collapsed.size ? "展开全部" : "折叠全部");
    const directCount = items.filter((i) => editableMemberCollection(i) && values.has(i.id)).length;
    setText(state.count, `已选 ${state.selected.size} / ${state.ids.length} · 直接授权 ${directCount} 项`);
    setDisabled(state.search, busy);
    setDisabled(state.toggle, busy || !state.ids.length);
    setDisabled(state.fold, !!state.query.trim() || !state.rows.some((r) => r.children.size));
    setDisabled(state.permission, busy);
    setDisabled(state.apply, busy || !state.selected.size);
    setDisabled(state.remove, busy || !state.selected.size);
    state.empty.hidden = state.rows.length > 0;
    for (const view of state.views) {
      const { row, node, check, fold, select, branch } = view;
      const ancestors = row.path.split("/").slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join("/"));
      node.hidden = !state.query.trim() && ancestors.some((path) => state.collapsed.has(path));
      check.checked = !!row.item && state.selected.has(row.item.id);
      setDisabled(check, busy || !row.matched || !row.item || !editableMemberCollection(row.item));
      fold.hidden = !row.primary || !row.children.size;
      setDisabled(fold, !!state.query.trim());
      const expanded = !state.collapsed.has(row.path) || !!state.query.trim();
      setText(fold, expanded ? "−" : "+");
      fold.setAttribute("aria-label", `${expanded ? "折叠" : "展开"}集合 ${row.path}`);
      fold.setAttribute("aria-expanded", String(expanded));
      if (select) {
        select.value = values.get(row.item.id) ?? "";
        setDisabled(select, busy || !row.matched);
      }
      if (branch) {
        const status = selectionState(state.selected, row.ids);
        setText(branch, status.all || status.mixed ? "取消分支" : "全选分支");
        branch.setAttribute("aria-label", `${status.all || status.mixed ? "取消选择分支" : "全选分支"} ${row.path}`);
        setDisabled(branch, busy || !row.ids.length);
      }
    }
  }

  function registerCollectionDialog(component, userId, firstValueFrom, EncString, accessSelections) {
    if (dialogs.has(component)) return;
    const state = { component, userId, firstValueFrom, EncString, accessSelections,
      selected: new Set(), collections: undefined, openingSnapshots: new Map(),
      subjects: [], revocations: new Map() };
    dialogs.set(component, state);
    component.vwSaveDescendantReaders = () => saveDescendantReaders(component);
    const { name, parent, selectedOrg } = component.formGroup.controls;
    const validator = () => {
      const fullName = parent.value ? `${parent.value}/${name.value ?? ""}` : name.value;
      const message = collectionPathError({ name: fullName, organizationId: selectedOrg.value },
        state.collections || [], component.collection());
      return message ? { vwCollectionPath: { message } } : null;
    };
    name.addValidators(validator);
    const revalidate = () => name.updateValueAndValidity();
    const pathSubscriptions = [parent, selectedOrg].map((control) =>
      control.valueChanges.subscribe(revalidate));
    const subscription = component.allCollections$.subscribe({
      next: (collections) => {
        state.collections = collections;
        const orgId = selectedOrg.value;
        if (orgId && !state.openingSnapshots.has(orgId) && collections.every((c) => c.organizationId === orgId)) {
          state.openingSnapshots.set(orgId, collections);
        }
        revalidate(); schedule();
      },
      error: () => { state.error = true; schedule(); },
    });
    const subjectSubscription = component.accessItems$?.subscribe({
      next: (subjects) => { state.subjects = subjects; state.refreshRevocations?.(); },
      error: () => { state.subjects = []; state.refreshRevocations?.(); },
    });
    const membershipSubscription = component.users$?.subscribe({
      next: (users) => { state.members = users.data; schedule(); },
    });
    component.destroyRef.onDestroy(() => {
      subscription.unsubscribe();
      subjectSubscription?.unsubscribe();
      membershipSubscription?.unsubscribe();
      pathSubscriptions.forEach((s) => s.unsubscribe());
      name.removeValidators(validator);
      state.panel?.remove();
      state.readerPanel?.remove();
      state.template?.panel.remove();
      state.note?.remove();
      dialogs.delete(component);
    });
    schedule();
  }

  function readerChanges(readers) {
    if (!readers) return null;
    const add = [...readers.selected].filter((id) => !readers.saved.has(id));
    const remove = [...readers.saved].filter((id) => !readers.selected.has(id));
    return add.length || remove.length ? { add, remove } : null;
  }

  function assignedMembersFirst(members, savedGrants) {
    const assigned = [];
    const unassigned = [];
    for (const member of members) {
      if (savedGrants.has(member.id)) assigned.push(member);
      else unassigned.push(member);
    }
    return assigned.concat(unassigned);
  }

  function canEditDescendantReaders(component) {
    const collection = component.collection();
    return !!(component.editMode && !component.dialogReadonly && component.organization()?.isAdmin &&
      collection && ordinaryCollection(collection));
  }

  function updateReaderStatus(state) {
    const changed = readerChanges(state.readers);
    state.component.vwReaderSaveEnabled.set(!!changed && !state.saving && !state.savingReaders);
    const message = state.readerError || state.readerSaveMessage ||
      (!state.readers || !state.members ? "正在加载角色…" : changed ? "有未保存的角色修改。" :
        state.readerList?.childElementCount === 0 ? "没有可分配该角色的成员。" : "");
    if (state.readerStatus && state.readerStatus.textContent !== message) state.readerStatus.textContent = message;
  }

  function renderDescendantReaders(state, collection, slot) {
    const component = state.component;
    if (!canEditDescendantReaders(component)) return;
    if (state.readerPanel?.parentNode !== slot) {
      const panel = element("div", "vw-descendant-readers");
      panel.append(element("p", "vw-access-hint",
        "选择可以查看此集合下所有现有及未来子集合的成员，然后点击“保存角色”。"));
      state.readerList = element("div", "vw-access-tree");
      state.readerList.setAttribute("role", "group");
      state.readerList.setAttribute("aria-label", "子集合只读角色成员");
      state.readerStatus = element("p", "vw-access-hint");
      state.readerStatus.setAttribute("role", "status");
      panel.append(state.readerList, state.readerStatus);
      slot.append(panel);
      state.readerPanel = panel;
      state.renderedMembers = undefined;
    }
    if (!state.readerRequest) {
      state.readerStatus.textContent = "正在加载角色…";
      state.readerRequest = component.collectionAdminService.apiService.send("GET",
        `/organizations/${collection.organizationId}/collections/${collection.id}/descendant-readers`, null, true, true)
        .then(({ memberIds }) => {
          if (!Array.isArray(memberIds)) throw new Error("角色数据格式无效。");
          state.readers = { saved: new Set(memberIds), selected: new Set(memberIds) };
        }).catch((error) => {
          state.readerError = "角色加载失败：" + (error.message || "请重新打开集合后重试。");
        }).finally(schedule);
    }
    updateReaderStatus(state);
    if (!state.readers || !state.members || state.renderedMembers === state.members) return;
    const { selected, saved } = state.readers;
    const rows = [];
    for (const member of assignedMembersFirst(state.members, saved)) {
      if (!saved.has(member.id) && (member.status !== 2 || member.type === 0 || member.type === 1)) continue;
      const row = element("div", "vw-access-row");
      const label = element("label");
      const checkbox = element("input");
      checkbox.type = "checkbox";
      checkbox.checked = selected.has(member.id);
      checkbox.disabled = !!state.savingReaders;
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) selected.add(member.id);
        else selected.delete(member.id);
        state.readerSaveMessage = "";
        updateReaderStatus(state);
      });
      label.append(checkbox, element("span", "", member.name ? `${member.name} (${member.email})` : member.email));
      row.append(label);
      rows.push(row);
    }
    state.readerList.replaceChildren(...rows);
    state.renderedMembers = state.members;
    updateReaderStatus(state);
  }

  async function saveDescendantReaders(component) {
    const state = dialogs.get(component);
    if (!canEditDescendantReaders(component)) throw new Error("仅组织所有者或管理员可分配子集合只读角色。");
    const change = readerChanges(state?.readers);
    if (!change || state.savingReaders || state.saving || state.applyingTemplate) return;
    state.savingReaders = true;
    state.readerSaveMessage = "正在保存角色…";
    state.readerPanel?.querySelectorAll("input").forEach((input) => { input.disabled = true; });
    updateReaderStatus(state);
    try {
      if (change.add.length) await state.refreshSavedCollections?.();
      const root = component.collection();
      const collections = state.openingSnapshots.get(root.organizationId) ?? state.collections;
      const payload = { collections: [{ id: root.id, descendantReaders: change }] };
      if (change.add.length) {
        if (!collections) throw new Error("未能加载集合层级，请重新打开集合后重试。");
        const savedRoot = collections.find((c) => c.id === root.id);
        if (!savedRoot) throw new Error("找不到该集合，请刷新后重试。");
        payload.hierarchy = descendantEdges(savedRoot, collectionHierarchy(collections, root.organizationId));
        payload.hierarchyRevision = await hierarchyRevision(collections);
      }
      await component.collectionAdminService.apiService.send("POST",
        `/organizations/${root.organizationId}/collections/bulk-update`, payload, true, true);
      state.readers.saved = new Set(state.readers.selected);
      state.renderedMembers = undefined;
      state.readerSaveMessage = "角色已保存。";
      schedule();
    } catch (error) {
      state.readerSaveMessage = "角色保存失败：" + (error.message || "请重试。");
      throw error;
    } finally {
      state.savingReaders = false;
      state.readerPanel?.querySelectorAll("input").forEach((input) => { input.disabled = false; });
      updateReaderStatus(state);
    }
  }

  function collectionTemplate(name, children) {
    const title = name.trim().normalize("NFC");
    const names = children.map((child) => child.trim().normalize("NFC"));
    if (!title) throw new Error("请填写模板名称。");
    if (!names.length || names.some((child) => !child || child.includes("/"))) {
      throw new Error("请逐行填写子集合名称，名称中不能包含 /。");
    }
    if (new Set(names).size !== names.length) throw new Error("子集合名称重复。");
    return { name: title, children: names };
  }

  function missingChildren(parent, children, collections) {
    const find = directoryIndex(collections.filter((c) => c.organizationId === parent.organizationId));
    if (parent.id && find(parent.name)?.id !== parent.id) throw new Error("父集合已变更，请重新打开集合。");
    return children.map((child) => ({ name: parent.name + "/" + child,
      organizationId: parent.organizationId, users: [], groups: [] })).filter((model) => !find(model.name));
  }

  async function refreshCreatedChildren(component, orgId, userId, existing) {
    const service = component.collectionAdminService;
    // The organization import returns no created IDs. Reconcile only new entries in the local vault.
    const known = new Set(existing.map((c) => c.id));
    try {
      const response = await service.apiService.getManyCollectionsWithAccessDetails(orgId);
      for (const collection of response.data) {
        if (!known.has(collection.id)) await service.updateLocalCollections(collection, userId);
      }
    } catch {
      component.toastService.showToast({ variant: "warning", message: "子集合已创建，请同步密码库查看。" });
    }
  }

  async function applyCollectionTemplate(state, parent, children) {
    const { component, firstValueFrom, userId } = state;
    const service = component.collectionAdminService;
    const orgId = parent.organizationId;
    const existing = await firstValueFrom(service.collectionAdminViews$(orgId, userId));
    const models = missingChildren(parent, children, existing);
    if (!models.length) return 0;
    const collections = await Promise.all(models.map((model) => service.encrypt(model, userId, false)));
    setImportParents(models, collections, existing, orgId);
    const revision = await hierarchyRevision(existing);
    if (await firstValueFrom(component.activeUserId$) !== userId || component.organization()?.id !== orgId ||
        component.destroyRef.destroyed) throw new Error("账号或组织已切换，请重新打开集合。");
    await service.apiService.send("POST", "/ciphers/import-organization?organizationId=" + orgId,
      { collections, ciphers: [], collectionRelationships: [], hierarchyRevision: revision }, true, false);
    await refreshCreatedChildren(component, orgId, userId, existing);
    return models.length;
  }

  async function openTemplateStore(state, orgId) {
    const { firstValueFrom, userId, EncString, component } = state;
    const service = component.collectionAdminService;
    const key = "vaultwarden:templates:" + userId + ":" + orgId;
    const keys = await firstValueFrom(service.keyService.orgKeys$(userId));
    const orgKey = keys?.[orgId];
    if (!orgKey) throw new Error("无法获取组织密钥。");
    let snapshot = win.localStorage.getItem(key);
    const templates = snapshot === null
      ? [collectionTemplate("私有化项目", ["服务器", "数据库", "远程连接", "平台账号"])]
      : JSON.parse(await service.encryptService.decryptString(new EncString(snapshot), orgKey))
        .map((template) => collectionTemplate(template.name, template.children));
    function checkVersion() {
      if (win.localStorage.getItem(key) !== snapshot) throw new Error("模板已在其他页面变更，请重新打开集合。");
    }
    async function save(next) {
      const value = await service.encryptService.encryptString(JSON.stringify(next), orgKey);
      checkVersion();
      win.localStorage.setItem(key, value.encryptedString);
      snapshot = value.encryptedString;
    }
    return { templates, save, checkVersion };
  }

  function renderTemplatePanel(state, anchor, orgId) {
    if (state.template?.orgId !== orgId) {
      state.template?.panel.remove();
      state.template = undefined;
    }
    if (!anchor || !orgId) return;
    if (state.template) {
      if (!state.template.panel.isConnected) anchor.after(state.template.panel);
      return;
    }
    const panel = element("fieldset", "vw-template-panel");
    panel.append(element("legend", "", "子集合模板"));
    const status = element("p", "vw-access-hint", "正在读取模板…");
    status.setAttribute("role", "status");
    panel.append(status);
    anchor.after(panel);
    const model = { panel, orgId };
    state.template = model;
    openTemplateStore(state, orgId).then((store) => {
      if (model !== state.template || state.component.destroyRef.destroyed) return;
      model.store = store;
      populateTemplatePanel(state, model, status);
    }).catch(() => { status.textContent = "无法读取本机模板，请检查浏览器存储或重新打开集合。"; });
  }

  function populateTemplatePanel(state, model, status) {
    const { panel, store } = model;
    const { component } = state;
    const actions = element("div", "vw-access-controls");
    const select = element("select");
    select.setAttribute("aria-label", "子集合模板");
    actions.append(select);
    const editor = element("div", "vw-template-editor");
    const title = element("input");
    const names = element("textarea");
    names.rows = 4;
    for (const [label, field] of [["模板名称", title], ["子集合名称，每行一个", names]]) {
      const wrapper = element("label", "", label);
      wrapper.append(field);
      editor.append(wrapper);
    }
    editor.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target === title) event.preventDefault();
    });
    editor.append(element("p", "vw-access-hint", "模板加密保存在本机浏览器，限当前账号和组织使用。更改仅影响后续创建。"));
    const buttons = element("div", "vw-access-controls");
    editor.append(buttons);
    status.before(actions, editor);
    function button(row, label, action) {
      const node = element("button", "vw-access-button", label);
      node.type = "button";
      node.addEventListener("click", async () => {
        if (panel.disabled) return;
        panel.disabled = true;
        try {
          store.checkVersion();
          await action();
        } catch (error) {
          status.textContent = error.message || "操作失败，请刷新后重试。";
        } finally {
          panel.disabled = false;
        }
      });
      row.append(node);
      return node;
    }
    function choose() {
      model.selected = store.templates.find((item) => item.name === select.value);
      editor.hidden = true;
      edit.disabled = remove.disabled = !model.selected;
      if (apply) apply.disabled = !model.selected;
      const hint = component.editMode ? "点击“创建子集合”立即补齐缺少的目录。" : "保存集合时创建，已有的子集合将跳过。";
      status.textContent = model.selected ? model.selected.children.join("、") + "。" + hint : "";
    }
    function refresh(selected) {
      select.replaceChildren();
      for (const name of ["", ...store.templates.map((item) => item.name)]) {
        const option = element("option", "", name || "不使用模板");
        option.value = name;
        select.append(option);
      }
      select.value = selected || "";
      choose();
    }
    function editTemplate(template) {
      model.editing = template;
      title.value = template?.name || "";
      names.value = template?.children.join("\n") || "";
      editor.hidden = false;
      if (apply) apply.disabled = true;
      status.textContent = "";
      title.focus();
    }
    select.addEventListener("change", choose);
    const apply = component.editMode && button(actions, "创建子集合", async () => {
      const parent = component.collection();
      // The upstream access selector marks itself dirty when it initializes.
      const { name, parent: location, access } = component.formGroup.controls;
      const path = location.value ? location.value + "/" + name.value : name.value;
      const grants = (items) => items.map(({ type, id, permission }) => [type, id, permission].join(":"))
        .sort().join(",");
      if (path !== parent.name || grants(access.value) !== grants(state.accessSelections(parent)) ||
          state.saving || state.savingReaders || readerChanges(state.readers) || state.revocations.size) {
        throw new Error("请先保存当前集合的修改，再应用模板。");
      }
      state.applyingTemplate = true;
      try {
        const count = await applyCollectionTemplate(state, parent, model.selected.children);
        if (!count) {
          status.textContent = "模板中的子集合均已存在。";
          return;
        }
        component.toastService.showToast({ variant: "success", message: "已创建 " + count + " 个子集合。" });
        component.close("saved");
      } finally {
        state.applyingTemplate = false;
      }
    });
    button(actions, "新增模板", () => editTemplate());
    const edit = button(actions, "编辑模板", () => editTemplate(model.selected));
    const remove = button(actions, "删除模板", async () => {
      if (!await component.dialogService.openSimpleDialog({ title: "删除模板？", type: "warning",
        content: "将删除本机模板「" + model.selected.name + "」。已创建的集合将保留。", acceptButtonText: "删除模板" })) return;
      const next = store.templates.filter((item) => item !== model.selected);
      await store.save(next);
      store.templates = next;
      refresh();
    });
    button(buttons, "保存模板", async () => {
      const template = collectionTemplate(title.value, names.value.trim().split(/\r?\n/));
      if (store.templates.some((item) => item !== model.editing && item.name === template.name)) {
        throw new Error("已经有同名模板。");
      }
      const next = store.templates.slice();
      if (model.editing) next[next.indexOf(model.editing)] = template;
      else next.push(template);
      await store.save(next);
      store.templates = next;
      refresh(template.name);
    });
    button(buttons, "取消编辑", choose);
    refresh();
  }

  function renderDialog(state) {
    const component = state.component;
    const original = component.collection();
    if (component.dialogReadonly) return;
    const host = [...win.document.querySelectorAll("app-collection-dialog")].find((e) =>
      !e.vwDialog || e.vwDialog === component);
    if (!host) return;
    host.vwDialog = component;
    const org = component.organization();
    const eligible = org?.canCreateNewCollections && org.canViewAllCollections &&
      (!component.editMode || (original && ordinaryCollection(original)));
    const anchor = host.querySelector('[formcontrolname="parent"]')?.closest("bit-form-field");
    renderTemplatePanel(state, anchor, eligible ? org.id : undefined);
    if (!component.editMode || !original) return;
    const descendants = (state.collections || []).filter((c) => isDescendant(c, original))
      .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    const nameInput = host.querySelector('input[formcontrolname="name"]');
    if (descendants.length && nameInput && !state.note?.isConnected) {
      state.note = element("p", "vw-rename-note",
        "修改名称或上级集合时，将同步保留全部子集合结构和登录项关联。");
      nameInput.closest("bit-form-field").after(state.note);
    }
    const slot = host.querySelector(".vw-descendant-reader-content");
    if (slot && component.tabIndex() === 2) renderDescendantReaders(state, original, slot);
    const access = host.querySelector("bit-access-selector");
    if (!access || state.panel?.isConnected) return;
    if (state.collections && !descendants.length) return;
    const panel = element("fieldset", "vw-descendant-access");
    panel.append(element("legend", "", "同时应用到子集合"));
    panel.append(element("p", "vw-access-hint",
      "勾选仅决定本次调整范围，不代表已有授权；取消勾选不会撤销已保存的权限。下方成员表的权限变更仅同步到勾选项，其他授权保持不变。"));
    if (!state.collections) {
      const status = element("p", "", state.error ? "子集合加载失败，请重新打开窗口。" : "正在加载子集合…");
      status.dataset.vwLoad = "true";
      panel.append(status);
      if (state.error) panel.setAttribute("role", "alert");
      access.before(panel);
      state.panel = panel;
      return;
    }
    const organization = component.organization();
    const selectable = descendants.filter((c) => c.canEdit(organization));
    const controls = element("div", "vw-access-controls");
    const count = element("span", "vw-access-count");
    count.setAttribute("aria-live", "polite");
    const checkboxes = new Map();
    const toggles = [];
    function updateCount() {
      state.saveError = undefined;
      count.textContent = `已选 ${state.selected.size} / ${selectable.length}`;
      for (const [id, input] of checkboxes) input.checked = state.selected.has(id);
      for (const toggle of toggles) {
        const status = selectionState(state.selected, toggle.ids);
        const active = status.all || status.mixed;
        toggle.button.textContent = active ? toggle.clear : toggle.select;
        toggle.button.setAttribute("aria-label", active ? toggle.clearLabel : toggle.selectLabel);
        toggle.button.setAttribute("aria-pressed", status.mixed ? "mixed" : String(status.all));
      }
      state.refreshRevocations?.();
    }
    function addToggle(parent, ids, select, clear, selectLabel = select, clearLabel = clear) {
      const button = element("button", "vw-access-button", select);
      button.type = "button";
      button.disabled = ids.length === 0;
      button.addEventListener("click", () => {
        toggleSelection(state.selected, ids);
        updateCount();
      });
      toggles.push({ button, ids, select, clear, selectLabel, clearLabel });
      parent.append(button);
    }
    addToggle(controls, selectable.map((c) => c.id), "全选子集合", "取消选择");
    controls.append(count);
    panel.append(controls);
    const tree = element("div", "vw-access-tree");
    tree.setAttribute("role", "group");
    tree.setAttribute("aria-label", "选择子集合");
    for (const entry of descendantRows(original, descendants)) {
      const { child, relative, depth, path, name } = entry;
      const row = element("div", "vw-access-row");
      row.style.setProperty("--vw-depth", Math.min(depth, 10));
      const label = element("label", "");
      label.title = path;
      const input = element("input");
      input.type = "checkbox";
      input.disabled = !child || !child.canEdit(organization);
      input.checked = !!child && state.selected.has(child.id);
      input.addEventListener("change", () => {
        if (!child) return;
        if (input.checked) state.selected.add(child.id);
        else state.selected.delete(child.id);
        updateCount();
      });
      if (child) checkboxes.set(child.id, input);
      label.append(input, element("span", "", name));
      row.append(label);
      const nested = selectable.filter((c) => c.name.startsWith(path + "/"));
      if (nested.length) {
        const ids = [...(!input.disabled ? [child.id] : []), ...nested.map((c) => c.id)];
        addToggle(row, ids, "全选此分支", "取消此分支",
          `全选分支 ${relative}`, `取消全选分支 ${relative}`);
      }
      if (input.disabled) row.append(element("span", "vw-access-hint", child ? "无管理权限" : "上级结构"));
      tree.append(row);
    }
    panel.append(tree);
    const revokePanel = element("div", "vw-descendant-revoke");
    revokePanel.append(element("h3", "", "仅撤销所选子集合授权"),
      element("p", "vw-access-hint",
        "父集合中已移除的成员或群组，也可在这里一次回收子集合授权。父集合、未勾选分支和其他成员的权限不变；组织级或其他来源的权限仍然有效。"));
    const revokeLabel = element("label", "", "要撤销的成员或群组");
    const revokeSelect = element("select");
    revokeSelect.setAttribute("aria-label", "要撤销的子集合成员或群组");
    revokeLabel.append(revokeSelect);
    const revokeButton = element("button", "vw-access-button", "安排撤销");
    revokeButton.type = "button";
    const revokeControls = element("div", "vw-revoke-controls");
    revokeControls.append(revokeLabel, revokeButton);
    const pending = element("ul", "vw-pending-revocations");
    const revokeStatus = element("p", "vw-access-hint");
    revokeStatus.setAttribute("role", "status");
    revokePanel.append(revokeControls, pending, revokeStatus);
    panel.append(revokePanel);
    state.refreshRevocations = () => {
      const previous = revokeSelect.value;
      const candidates = revocationCandidates(selectable, state.selected, state.subjects);
      const placeholder = element("option", "", candidates.length ? "-- 选择要撤销的授权 --" :
        state.selected.size ? "所选子集合没有直接授权" : "请先勾选子集合");
      placeholder.value = "";
      revokeSelect.replaceChildren(placeholder);
      for (const candidate of candidates) {
        if (state.revocations.has(candidate.key)) continue;
        const option = element("option", "", candidate.label);
        option.value = candidate.key;
        revokeSelect.append(option);
      }
      if ([...revokeSelect.options].some((o) => o.value === previous)) revokeSelect.value = previous;
      revokeSelect.disabled = !!state.saving || !candidates.length;
      revokeButton.disabled = !!state.saving || !revokeSelect.value;
      pending.replaceChildren();
      for (const [key, candidate] of state.revocations) {
        const row = element("li", "");
        const cancel = element("button", "vw-access-button", "取消此次撤销");
        cancel.type = "button";
        cancel.disabled = !!state.saving;
        cancel.setAttribute("aria-label", "取消此次撤销：" + candidate.label);
        cancel.addEventListener("click", () => {
          state.saveError = undefined;
          state.revocations.delete(key);
          state.refreshRevocations();
        });
        row.append(element("span", "", candidate.label), cancel);
        pending.append(row);
      }
      revokeStatus.setAttribute("role", state.saveError ? "alert" : "status");
      revokeStatus.textContent = state.saveError || (state.revocations.size ? state.selected.size ?
        `已安排撤销 ${state.revocations.size} 项授权，将随“保存”仅应用到 ${state.selected.size} 个勾选子集合。` :
        "请勾选要撤销授权的子集合，或取消已安排的撤销操作；当前不会提交。" :
        "此处不自动保存；选择授权并安排撤销后，点击窗口底部的“保存”一次生效。");
    };
    revokeSelect.addEventListener("change", () => { revokeButton.disabled = !revokeSelect.value || !!state.saving; });
    revokeButton.addEventListener("click", () => {
      if (state.saving) return;
      const candidate = revocationCandidates(selectable, state.selected, state.subjects)
        .find((c) => c.key === revokeSelect.value);
      if (!candidate) return;
      state.saveError = undefined;
      state.revocations.set(candidate.key, candidate);
      state.refreshRevocations();
    });
    access.before(panel);
    state.panel = panel;
    updateCount();
  }

  function addCollectionRelations(payload, original, edited, collections, updates) {
    if (original.name === edited.name) return;
    const before = collectionHierarchy(collections, edited.organizationId);
    const updated = new Map(updates.map((u) => [u.model.id, u.model]));
    const after = collectionHierarchy(collections.map((c) => updated.get(c.id) || c), edited.organizationId);
    const byId = new Map(payload.collections.map((r) => [r.id, r]));
    const originals = new Map(collections.map((c) => [c.id, c]));
    for (const { id, parentId } of descendantEdges(edited, after)) {
      const request = byId.get(id);
      if (request) request.parentId = parentId;
      else if (before.parentId(originals.get(id)) !== parentId) payload.collections.push({ id, parentId });
    }
  }

  function keepReaderDraft(component, saved) {
    const state = dialogs.get(component);
    if (!readerChanges(state?.readers)) return false;
    component.vwSavedResult = { action: "saved", collection: saved };
    component.formGroup.markAsPristine();
    state.selected.clear();
    state.revocations.clear();
    state.panel?.remove();
    state.panel = undefined;
    state.refreshRevocations = undefined;
    component.tabIndex.set(2);
    return true;
  }

  async function saveCollection(component, edited, userId, firstValueFrom) {
    const state = dialogs.get(component);
    if (state?.applyingTemplate) throw new Error("正在创建子集合，请稍候。");
    await state?.refreshSavedCollections?.();
    const selected = [...state?.selected || []];
    const revocations = [...state?.revocations.values() || []];
    const controls = [...state?.panel?.querySelectorAll("input, button, select") || []];
    const disabled = controls.map((input) => input.disabled);
    if (state) { state.saving = true; state.saveError = undefined; }
    controls.forEach((input) => { input.disabled = true; });
    try {
      const collections = await firstValueFrom(component.allCollections$);
      const original = component.collection();
      const organization = component.organization();
      const updates = planCollectionUpdate(original, edited, collections,
        selected, organization, {
          users: revocations.filter((r) => r.dimension === "users").map((r) => r.id),
          groups: revocations.filter((r) => r.dimension === "groups").map((r) => r.id),
        });
      const service = component.collectionAdminService;
      const originals = new Map(collections.map((c) => [c.id, c]));
      const requests = await Promise.all(updates.map(async (update) => {
        const request = await service.encrypt(update.model, userId, true);
        if (originals.get(update.model.id)?.name === update.model.name) delete request.name;
        if (!update.usersChanged) delete request.users;
        if (!update.groupsChanged) delete request.groups;
        return { ...request, id: update.model.id };
      }));
      const payload = { collections: requests };
      addCollectionRelations(payload, original, edited, collections, updates);
      if (original.name !== edited.name) {
        payload.hierarchyRevision = await hierarchyRevision(state?.openingSnapshots.get(edited.organizationId) ?? collections);
      }
      const response = await service.apiService.send("POST",
        `/organizations/${edited.organizationId}/collections/bulk-update`,
        payload, true, true);
      for (const collection of response.data) {
        await service.updateLocalCollections(collection, userId);
      }
      if (readerChanges(state?.readers)) {
        // The native allCollections$ replays the opening GET. Re-read persisted
        // names and their encrypted revision before saving more on this dialog.
        state.refreshSavedCollections = async () => {
          const fresh = await firstValueFrom(service.collectionAdminViews$(edited.organizationId, userId));
          state.openingSnapshots.set(edited.organizationId, fresh);
          component.vwSavedCollections.next(fresh);
          state.refreshSavedCollections = undefined;
        };
        try {
          await state.refreshSavedCollections();
        } catch {
          state.readerSaveMessage = "集合已保存。保存角色时将重新读取集合层级。";
        }
      }
      const saved = response.data.find((c) => c.id === edited.id);
      // Callers upsert a returned collection again; omit one the user can no longer access.
      return saved?.assigned ? saved : undefined;
    } catch (error) {
      if (state) state.saveError = error.message || "无法保存权限，请检查所选范围后重试。";
      throw error;
    } finally {
      if (state) state.saving = false;
      controls.forEach((input, index) => { input.disabled = disabled[index]; });
      state?.refreshRevocations?.();
    }
  }

  async function createCollection(component, model, userId, firstValueFrom) {
    const collections = await firstValueFrom(component.allCollections$);
    const message = collectionPathError(model, collections);
    if (message) throw new Error(message);
    const state = dialogs.get(component);
    const template = state?.template;
    let children = [];
    if (template?.selected) {
      if (template.orgId !== model.organizationId || state.userId !== userId) throw new Error("账号或组织已切换。");
      template.store.checkVersion();
      children = missingChildren(model, template.selected.children, collections);
    }
    const service = component.collectionAdminService;
    const models = [model, ...children];
    const encrypted = await Promise.all(models.map((entry) => service.encrypt(entry, userId, false)));
    setImportParents(models, encrypted, collections, model.organizationId);
    const request = encrypted[0];
    request.hierarchyRevision = await hierarchyRevision(state?.openingSnapshots.get(model.organizationId) ?? collections);
    if (children.length) {
      request.templateChildren = encrypted.slice(1).map(({ name, childIds }) => ({ name, childIds }));
      if (await firstValueFrom(component.activeUserId$) !== userId) throw new Error("账号已切换。");
    }
    const response = await service.apiService.postCollection(model.organizationId, request);
    model.id = response.id;
    await service.updateLocalCollections(response, userId);
    if (children.length) await refreshCreatedChildren(component, model.organizationId, userId, collections);
    return response;
  }

  const loginImports = new WeakMap();

  const loginExample = [
    "[应用服务器]",
    "群组：服务器",
    "用户名：demo",
    "网址：192.0.2.10:22",
    "密码：示例密码",
    "备注：测试环境",
  ].join("\n");

  function loginImportPlaceholder(format) {
    return format === "vwlogintxt" ? loginExample : "";
  }

  function parseLoginText(text) {
    const records = [];
    let record, field;
    const lines = text.replace(/^\uFEFF/, "").split(/\r\n?|\n/);
    for (const [index, line] of lines.entries()) {
      const title = line.trim().match(/^\[(.*)\]$/);
      if (title) {
        if (!title[1].trim()) throw new Error("第 " + (index + 1) + " 行的登录项名称为空。");
        record = { name: title[1].trim(), line: index + 1 };
        records.push(record);
        field = undefined;
        continue;
      }
      const match = line.match(/^\s*(群组|用户名|网址|密码|备注)\s*[:：] ?(.*)$/);
      if (record && match) {
        field = match[1];
        if (Object.hasOwn(record, field)) throw new Error("第 " + (index + 1) + " 行的字段重复。");
        // One optional separator space belongs to the format. Preserve remaining password spaces.
        record[field] = field === "密码" || field === "备注" ? match[2] : match[2].trim();
      } else if (field === "备注") {
        record.备注 += "\n" + line;
      } else if (line.trim()) {
        throw new Error("第 " + (index + 1) + " 行无法识别，请检查 [名称] 和字段格式。");
      }
    }
    if (!records.length) throw new Error("请选择文件或粘贴以 [名称] 开头的登录项。");
    for (const item of records) {
      if (!Object.hasOwn(item, "密码")) throw new Error("第 " + item.line + " 行开始的登录项缺少密码字段。");
      if (item.群组 && item.群组.split("/").some((part) => !part.trim())) {
        throw new Error("第 " + item.line + " 行开始的登录项包含空的群组路径。");
      }
    }
    return records;
  }

  function directoryIndex(directories) {
    const paths = new Map();
    for (const directory of directories) {
      if (!directory.id || !ordinaryCollection(directory)) continue;
      if (directory.decryptionFailure || !directory.name) throw new Error("部分目录无法解密，请刷新后再试。");
      const key = collectionPathKey(directory.name);
      paths.set(key, paths.has(key) ? null : directory);
    }
    return (name) => {
      const directory = paths.get(collectionPathKey(name));
      if (directory === null) throw new Error("目标位置有多个同名目录，请先处理重名：" + name);
      return directory;
    };
  }

  function planLoginImport(records, existing, target, organizationId) {
    const find = directoryIndex(existing.filter((entry) => !organizationId || entry.organizationId === organizationId));
    if (target && find(target.name)?.id !== target.id) throw new Error("所选目录已变更，请重新选择。");
    const destinations = new Map();
    const base = target?.name || "";
    const prefix = collectionPathKey(base);
    const items = records.map((record) => {
      const group = collectionPathKey(record.群组 || "");
      let path = group;
      if (base) {
        if (!group || group === prefix || group === prefix.split("/").at(-1)) path = base;
        else path = base + "/" + (group.startsWith(prefix + "/") ? group.slice(prefix.length + 1) : group);
      }
      if (!destinations.has(path)) {
        const current = path && find(path);
        destinations.set(path, { name: current?.name || path, id: current?.id, count: 0 });
      }
      const destination = destinations.get(path);
      destination.count++;
      const item = { type: 1, name: record.name, favorite: false,
        notes: record.备注?.replace(/\n+$/, "") || null,
        login: { username: record.用户名 || null, password: record.密码,
          uris: record.网址 ? [{ uri: record.网址, match: null }] : [] } };
      if (path) {
        destination.reference ??= destination.id || globalThis.crypto.randomUUID();
        if (organizationId) item.collectionIds = [destination.reference];
        else item.folderId = destination.reference;
      }
      return item;
    });
    const groups = [...destinations.values()];
    const directories = groups.filter((group) => group.name);
    const data = { encrypted: false, items };
    data[organizationId ? "collections" : "folders"] = directories.map(({ name, reference }) => ({ id: reference, name }));
    return { groups, directories, data };
  }

  async function readLoginFile(file) {
    // Replacement characters from a lossy decode would silently change passwords.
    try {
      const bytes = await file.arrayBuffer();
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new Error("无法读取文件，请使用 UTF-8 编码的 TXT 文件或粘贴文本。");
    }
  }

  function writableLoginCollection(collection, org) {
    return !!org && collection.organizationId === org.id && !!collection.id &&
      ordinaryCollection(collection) && !collection.decryptionFailure &&
      !collection.id.startsWith(structuralPrefix) && collection.readOnly === false &&
      !!(collection.assigned || collection.manage);
  }

  function collectionImportTarget(header) {
    const collection = header.collection?.node;
    const org = header.activeOrganization;
    if (!collection || !org?.enabled || header.loading || !header.canCreateCipher ||
        header.filter?.collectionId !== collection.id || collection.type === 1 ||
        !collectionPath(collection) || !writableLoginCollection(collection, org)) return null;
    return collection;
  }

  async function openCollectionImport(header, dialog, firstValueFrom) {
    const collection = collectionImportTarget(header);
    if (!collection) return;
    const org = header.activeOrganization;
    const account = await firstValueFrom(header.accountService.activeAccount$);
    if (!account?.id || collectionImportTarget(header) !== collection || header.activeOrganization !== org) return;
    const name = collectionPath(collection);
    const vwTarget = { id: collection.id, name, organizationId: org.id, userId: account.id,
      label: org.name + " / " + name };
    header.dialogService.open(dialog, { data: { vwTarget } });
  }

  function setupCollectionImport(component) {
    const target = component.vwTarget;
    component.organizationId = target.organizationId;
    component.format = "vwlogintxt";
    component.featuredImportSources = [];
    component.importSources = [];
    component.formGroup.patchValue({ vaultSelector: target.organizationId, targetSelector: target,
      source: component.format, format: component.format });
  }

  function importDestination(collection, org, format) {
    if (!org || collection.organizationId !== org.id) return false;
    if (format !== "vwlogintxt" || org.isAdmin) return !!collection.manage;
    return writableLoginCollection(collection, org);
  }

  function resetImportTarget(component, vault, organizations) {
    const { targetSelector, vaultSelector, format } = component.formGroup.controls;
    const org = organizations.find((o) => o.id === vault);
    // A format change may remove the selected organization from the available options.
    if (vault && vault !== "myVault" && !org) {
      vaultSelector.setValue(null, { emitEvent: false });
      vaultSelector.setErrors({ required: true });
      component.organizationId = undefined;
    }
    const selected = targetSelector.value;
    if (selected && (vault === "myVault" ? !selected.organizationId : importDestination(selected, org, format.value))) return;
    targetSelector.setValue(null);
  }

  function writableTarget(collections, org, target) {
    if (!target || !org || org.enabled === false) throw new Error("请选择一个当前可写的集合。");
    const current = collections.find((c) => c.id === target.id && writableLoginCollection(c, org));
    if (!current || current.type === 1 || current.name !== target.name || target.organizationId !== org.id) {
      throw new Error("请选择一个当前可写的集合。");
    }
    return current;
  }

  function scopedLoginImport(records, available, org, target) {
    const root = writableTarget(available, org, target);
    const branch = available.filter((c) => c.organizationId === org.id && ordinaryCollection(c) &&
      !c.decryptionFailure && (c.id === root.id || isDescendant(c, root)));
    const plan = planLoginImport(records, branch, root, org.id);
    const allowed = new Set(branch.filter((c) => c.type !== 1 && writableLoginCollection(c, org)).map((c) => c.id));
    const invalid = plan.directories.filter((d) => !allowed.has(d.id));
    if (invalid.length && org.canCreateNewCollections === false && !org.isAdmin &&
        !available.some((c) => c.name && isDescendant(c, root))) {
      // The server verifies the hierarchy again, including children invisible to this member.
      const local = planLoginImport(records.map((record) => ({ ...record, 群组: "" })), branch, root, org.id);
      return { ...local, requireLeaf: true };
    }
    if (invalid.length) {
      throw new Error("以下集合不存在或无写入权限，请检查群组：" + invalid.map((d) => d.name).join("、"));
    }
    return plan;
  }

  async function importLoginText(component, firstValueFrom) {
    const { importService: service, organizationId, formGroup: { controls } } = component;
    const target = controls.targetSelector.value;
    let result;
    try {
      const userId = await firstValueFrom(component.activeUserId$);
      const fixed = component.vwTarget;
      if (fixed && (fixed !== target || fixed.userId !== userId || fixed.organizationId !== organizationId)) {
        throw new Error("账号或集合已切换，请重新打开批量导入。");
      }
      if (!userId || (organizationId && component.organization?.id !== organizationId)) {
        throw new Error("请重新选择目标密码库。");
      }
      if (organizationId && target?.type === component.DefaultCollectionType) {
        throw new Error("请选择普通集合，或切换到个人密码库导入文件夹。");
      }
      const file = controls.file.value;
      const records = parseLoginText(file ? await readLoginFile(file) : controls.fileContents.value || "");
      const scoped = !!fixed || (!!organizationId && !component.organization.isAdmin);
      let plan;
      if (scoped) {
        const available = await firstValueFrom(component.collectionService.decryptedCollections$(userId));
        plan = scopedLoginImport(records, available, component.organization, target);
      } else {
        const existing = organizationId && component.organization.canViewAllCollections
          ? await firstValueFrom(service.vwCollections.collectionAdminViews$(organizationId, userId))
          : await firstValueFrom(organizationId ? component.collections$ : component.folders$);
        plan = planLoginImport(records, existing, target, organizationId);
      }
      const { groups, directories, data } = plan;
      if (organizationId && directories.some((d) => !d.id) && !component.organization.canCreateNewCollections) {
        throw new Error("部分群组需要新建集合，请由有创建权限的成员导入。");
      }
      const summary = groups.map((group) => (group.name || "未分配") +
        (group.name && !group.id ? "（新建）" : "") + " " + group.count + " 条").join("，");
      const confirmed = await component.dialogService.openSimpleDialog({
        title: "导入 " + records.length + " 条登录项到「" + (component.organization?.name || "个人密码库") + "」",
        content: (plan.requireLeaf ? "将忽略群组，全部导入当前集合。" : "") + summary +
          "。同名登录项会分别新增，重复导入会产生副本。",
        type: "info", acceptButtonText: "确认导入",
      });
      if (!confirmed) return;
      if (component.destroyRef?.destroyed || component.organizationId !== organizationId || controls.targetSelector.value !== target ||
          await firstValueFrom(component.activeUserId$) !== userId) throw new Error("导入目标已切换，请重新导入。");
      const importer = service.getImporter("bitwardenjson", async () => null, organizationId);
      result = await importer.parse(JSON.stringify(data));
      const views = organizationId ? result.collections : result.folders;
      const relations = organizationId ? result.collectionRelationships : result.folderRelationships;
      if (views.length !== directories.length || result.ciphers.length !== records.length ||
          relations.length !== directories.reduce((total, d) => total + d.count, 0)) {
        throw new Error("登录项和目录对应关系不完整，请检查导入内容。");
      }
      // Temporary JSON references must never become real vault IDs.
      views.forEach((view, index) => { view.id = directories[index].id ?? null; });
      for (const cipher of result.ciphers) cipher.folderId = null;
      loginImports.set(result, { userId, organizationId, count: records.length, scoped, requireLeaf: plan.requireLeaf,
        destinations: scoped ? directories.map(({ id, name }) => ({ id, name, organizationId })) : undefined,
        collectionIds: scoped ? data.items.map((item) => item.collectionIds[0]) : undefined,
        target: target && { id: target.id, name: target.name, organizationId: target.organizationId } });
    } catch (error) {
      component.toastService.showToast({ variant: "error", message: error.message || "无法读取登录项。" });
      return;
    }
    await component.doImport(async () => {
      const imported = await service.importImportResult(result, organizationId, null,
        component.organization?.canAccessImport && component.isFromAC);
      controls.fileContents.reset();
      controls.file.reset();
      return imported;
    });
  }

  async function checkLoginImport(service, userId, orgId, result, request, firstValueFrom) {
    const plan = loginImports.get(result);
    if (!plan) return;
    const account = await firstValueFrom(service.accountService.activeAccount$);
    if (account?.id !== plan.userId || userId !== plan.userId || orgId !== (plan.organizationId ?? undefined) ||
        request.ciphers.length !== plan.count) throw new Error("账号、组织或可导入的登录项已变更，请重新导入。");
  }

  async function importPersonal(service, userId, result, request, firstValueFrom) {
    await checkLoginImport(service, userId, undefined, result, request, firstValueFrom);
    return service.importApiService.postImportCiphers(request);
  }

  function setImportParents(plain, encrypted, existing, organizationId) {
    if (plain.length !== encrypted.length) throw new Error("导入集合与加密请求不匹配。");
    const current = existing.filter((c) => c.organizationId === organizationId);
    const currentIds = new Set(current.map((c) => c.id));
    const added = [];
    for (const [index, collection] of plain.entries()) {
      // A foreign export can carry UUIDs. Only IDs already present in this organization are reused.
      if (!currentIds.has(encrypted[index].id)) added.push({ id: index, name: collection.name, organizationId });
    }
    if (!added.length) return false;
    const tree = collectionHierarchy([...current, ...added], organizationId);
    for (const collection of added) {
      const parent = tree.parentId(collection);
      if (typeof parent === "number") encrypted[collection.id].parentIndex = parent;
      else encrypted[collection.id].parentId = parent;
    }
    const addedPaths = new Set(added.map((c) => c.name));
    for (const collection of current.filter(ordinaryCollection)) {
      let path = collection.name;
      while (path.includes("/")) {
        path = path.slice(0, path.lastIndexOf("/"));
        if (!addedPaths.has(path)) continue;
        const parent = tree.parentId(collection);
        if (typeof parent === "number") (encrypted[parent].childIds ??= []).push(collection.id);
        break;
      }
    }
    return true;
  }

  async function importOrganization(service, orgId, userId, collections, request, firstValueFrom, result) {
    const plan = loginImports.get(result);
    if (plan?.scoped) {
      const org = (await firstValueFrom(service.vwOrganizations.organizations$(userId))).find((o) => o.id === orgId);
      const existing = await firstValueFrom(service.collectionService.decryptedCollections$(userId));
      const target = writableTarget(existing, org, plan.target);
      if (plan.requireLeaf && (org.canCreateNewCollections !== false || org.isAdmin ||
          existing.some((c) => c.name && isDescendant(c, target)))) {
        throw new Error("集合层级或权限已变更，请重新导入。");
      }
      for (const destination of plan.destinations) {
        const current = writableTarget(existing, org, destination);
        if (current.id !== target.id && !isDescendant(current, target)) throw new Error("子集合路径已变更。");
      }
      await checkLoginImport(service, userId, orgId, result, request, firstValueFrom);
      return service.importApiService.apiService.send("POST",
        "/organizations/" + encodeURIComponent(orgId) + "/collections/" + encodeURIComponent(target.id) + "/import-logins",
        { ciphers: request.ciphers, collectionIds: plan.collectionIds, ...(plan.requireLeaf && { requireLeaf: true }) }, true, false);
    }
    if (collections?.length) {
      const organizations = await firstValueFrom(service.vwOrganizations.organizations$(userId));
      const org = organizations.find((o) => o.id === orgId);
      if (!org || (plan && !org.isAdmin)) throw new Error("当前账号无法访问导入的组织。");
      if (org.canViewAllCollections) {
        const existing = await firstValueFrom(service.vwCollections.collectionAdminViews$(orgId, userId));
        if (plan) {
          const find = directoryIndex(existing.filter((c) => c.organizationId === orgId));
          if ((plan.target && find(plan.target.name)?.id !== plan.target.id) ||
              collections.some((c) => find(c.name)?.id !== (c.id ?? undefined))) {
            throw new Error("集合已变更，请重新确认导入位置。");
          }
        }
        if (setImportParents(collections, request.collections, existing, orgId)) {
          request.hierarchyRevision = await hierarchyRevision(existing);
        }
      }
      const account = await firstValueFrom(service.accountService.activeAccount$);
      if (account?.id !== userId) throw new Error("当前账号已切换，请重新导入。");
    }
    await checkLoginImport(service, userId, orgId, result, request, firstValueFrom);
    return service.importApiService.postImportOrganizationCiphers(orgId, request);
  }

  function canAssignItemAccess(row) {
    const organization = row.organizations?.find((org) => String(org.id) === String(row.cipher?.organizationId));
    const login = row.cipher?.type === 1 || Object.prototype.hasOwnProperty.call(row.cipher?.type || {}, "login");
    return !!organization?.isAdmin && !!row.cipher?.organizationId && login &&
      !row.isDeleted && !row.isPartial && !row.disabled;
  }

  function cloneSourceWithoutItemAccess(cipher) {
    const cloned = copy(cipher);
    cloned.collectionIds = (cipher.collectionIds || []).filter((id) => id !== cipher.id);
    return cloned;
  }

  function registerCipherRow(row, firstValueFrom) {
    cipherRows.set(row, { firstValueFrom });
    schedule();
  }

  function unregisterCipherRow(row) {
    const state = cipherRows.get(row);
    state?.button?.remove();
    cipherRows.delete(row);
    if (itemDialog?.row === row && !itemDialog.saving) itemDialog.close();
  }

  function renderCipherRows() {
    for (const [row, state] of cipherRows) {
      if (!canAssignItemAccess(row)) {
        state.button?.remove();
        state.button = undefined;
        continue;
      }
      if (state.button?.isConnected && state.cipherId === row.cipher.id) continue;
      state.button?.remove();
      const title = win.document.getElementById("cipher-btn-" + row.cipher.id);
      const actions = title?.closest("tr")?.querySelector("td:last-child > span");
      if (!actions) continue;
      const button = element("button", "vw-access-button vw-item-access-trigger", "单项权限");
      button.type = "button";
      button.setAttribute("aria-label", `分配单项权限：${row.cipher.name}`);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        openItemAccess(row, state.firstValueFrom);
      });
      actions.prepend(button);
      state.button = button;
      state.cipherId = row.cipher.id;
    }
  }

  function itemPermission(entry) {
    return (entry.readOnly ? "view" : "edit") + (entry.hidePasswords ? "-hidden" : "");
  }

  const itemModes = {
    view: "查看项目", "view-hidden": "查看项目，隐藏密码",
    edit: "编辑项目", "edit-hidden": "编辑项目，隐藏密码",
  };

  function itemAccessLabels(member, saved, draft) {
    function label(access, empty) {
      if (access === null) return empty;
      if (typeof access?.readOnly !== "boolean" || typeof access?.hidePasswords !== "boolean") return "服务端未提供";
      return itemModes[itemPermission(access)];
    }
    return {
      collection: label(member.collectionAccess, "无集合授权"),
      effective: label(member.effectiveAccess, "无访问权限"),
      pending: saved === draft ? "" : `待保存。已保存的单项授权为“${itemModes[saved] ?? "未单独授权"}”。`,
    };
  }

  function itemGrants(selections) {
    return [...selections].map(([id, mode]) => {
      if (!Object.hasOwn(itemModes, mode)) {
        throw new Error("不支持的单项权限级别。");
      }
      return { id, readOnly: mode.startsWith("view"), hidePasswords: mode.endsWith("-hidden"), manage: false };
    });
  }

  async function saveItemAccess(row, selections, userId, firstValueFrom) {
    const service = row.vwCollectionAdminService;
    const cipher = row.cipher;
    const model = { organizationId: cipher.organizationId,
      name: `单项授权/${cipher.name.replaceAll("/", " · ")} [${String(cipher.id).slice(0, 8)}]`,
      users: itemGrants(selections), groups: [] };
    const request = await service.encrypt(model, userId, false);
    const account = await firstValueFrom(row.accountService.activeAccount$);
    if (account?.id !== userId) throw new Error("当前账号已变化，请重新打开单项权限窗口。");
    const response = await service.apiService.send("PUT",
      `/organizations/${cipher.organizationId}/ciphers/${cipher.id}/item-access`,
      { name: request.name, users: request.users }, true, true);
    // The server has committed. Do not let a cache failure look like a rejected permission write.
    try {
      if (response.collection) await service.updateLocalCollections(response.collection, userId);
      const stored = await row.cipherService.get(cipher.id, userId);
      if (stored) {
        const collectionIds = new Set(stored.collectionIds || []);
        if (response.collection) collectionIds.add(response.collection.id);
        else collectionIds.delete(cipher.id);
        stored.collectionIds = [...collectionIds];
        stored.revisionDate = new Date(response.revisionDate);
        await row.cipherService.upsert(stored.toCipherData(), userId);
      }
    } catch (_) {
      return { ...response, needsRefresh: true };
    }
    return response;
  }

  async function openItemAccess(row, firstValueFrom) {
    if (!canAssignItemAccess(row) || itemDialog) return;
    const dialog = element("dialog", "vw-item-access-dialog");
    const form = element("form");
    const heading = element("h2", "", "分配单项权限");
    heading.id = "vw-item-access-title";
    dialog.setAttribute("aria-labelledby", heading.id);
    const header = element("header");
    header.append(heading, element("p", "vw-access-hint", row.cipher.name));
    const body = element("div", "vw-item-access-body");
    body.append(element("p", "vw-item-access-notice",
      "单项授权只用于此登录项。取消单项授权后，成员仍可通过已有集合等来源访问。"));
    const status = element("p", "vw-item-access-status", "正在加载成员和单项权限…");
    status.setAttribute("role", "status");
    body.append(status);
    const footer = element("footer");
    const save = element("button", "vw-item-save", "保存单项权限");
    save.type = "submit";
    save.disabled = true;
    const cancel = element("button", "vw-item-cancel", "取消");
    cancel.type = "button";
    footer.append(save, cancel);
    form.append(header, body, footer);
    dialog.append(form);
    win.document.body.append(dialog);
    const previousFocus = win.document.activeElement;
    let saving = false;
    const context = { row, get saving() { return saving; }, close() {
      dialog.close();
      dialog.remove();
      if (itemDialog === context) itemDialog = undefined;
      if (previousFocus?.isConnected) previousFocus.focus();
    } };
    itemDialog = context;
    cancel.addEventListener("click", () => { if (!saving) context.close(); });
    dialog.addEventListener("cancel", (event) => { event.preventDefault(); if (!saving) context.close(); });
    dialog.showModal();
    const selections = new Map();
    let userId;
    const searchLabel = element("label", "", "搜索成员");
    const search = element("input", "vw-item-search");
    search.type = "search";
    search.id = "vw-item-member-search";
    searchLabel.htmlFor = search.id;
    const list = element("div", "vw-item-members");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", "登录项授权成员");
    const empty = element("p", "vw-access-hint", "没有可单独授权的成员。");
    let memberRows = [];
    function filterMembers() {
      const query = search.value.trim().toLocaleLowerCase();
      for (const entry of memberRows) entry.line.hidden = !entry.identity.includes(query);
    }
    search.addEventListener("input", filterMembers);

    function renderMembers(response, completed) {
      const dirty = new Set();
      selections.clear();
      for (const grant of response.users) selections.set(grant.id, itemPermission(grant));
      const members = response.members.filter((m) => !m.fullAccess && m.type !== 0 && m.type !== 1);
      memberRows = assignedMembersFirst(members, selections).map((member) => {
        const saved = selections.get(member.id);
        const identity = member.name ? `${member.name} (${member.email})` : member.email;
        const line = element("div", "vw-item-member");
        line.append(element("strong", "vw-item-identity", identity + (member.status !== 2 ? "（未确认或已撤销）" : "")));
        const labels = itemAccessLabels(member, saved, saved);
        const facts = element("dl", "vw-item-access-facts");
        for (const [label, value] of [["通过集合", labels.collection], ["当前生效", labels.effective]]) {
          const pair = element("div");
          pair.append(element("dt", "", label), element("dd", "", value));
          facts.append(pair);
        }
        const controls = element("div", "vw-item-grant-controls");
        const label = element("label");
        const check = element("input");
        check.type = "checkbox";
        check.checked = saved !== undefined;
        check.disabled = completed || (member.status !== 2 && !check.checked);
        check.setAttribute("aria-label", `${identity} 的单项授权`);
        label.append(check, element("span", "", "单项授权"));
        const select = element("select");
        select.setAttribute("aria-label", `${identity} 的单项权限级别`);
        for (const [value, title] of [["", "未单独授权"], ...Object.entries(itemModes)]) {
          const option = element("option", "", title);
          option.value = value;
          option.disabled = value === "";
          select.append(option);
        }
        select.value = saved ?? "";
        select.disabled = completed || !check.checked || member.status !== 2;
        const pending = element("span", "vw-item-pending");
        pending.hidden = true;
        function updateDraft(mode) {
          if (mode === undefined) selections.delete(member.id);
          else selections.set(member.id, mode);
          select.value = mode ?? "";
          select.disabled = mode === undefined || member.status !== 2;
          pending.textContent = itemAccessLabels(member, saved, mode).pending;
          pending.hidden = !pending.textContent;
          if (mode === saved) dirty.delete(member.id);
          else dirty.add(member.id);
          status.textContent = dirty.size ? `有 ${dirty.size} 位成员的单项授权变更待保存。` : `已单独授权 ${selections.size} 人。`;
        }
        check.addEventListener("change", () => updateDraft(check.checked ? saved ?? "view" : undefined));
        select.addEventListener("change", () => updateDraft(select.value));
        controls.append(label, select, pending);
        line.append(facts, controls);
        return { line, identity: identity.toLocaleLowerCase() };
      });
      list.replaceChildren(...memberRows.map((entry) => entry.line));
      empty.hidden = members.length > 0;
      filterMembers();
    }

    try {
      const account = await firstValueFrom(row.accountService.activeAccount$);
      if (!account) throw new Error("请先登录后再分配权限。");
      userId = account.id;
      const response = await row.vwCollectionAdminService.apiService.send("GET",
        `/organizations/${row.cipher.organizationId}/ciphers/${row.cipher.id}/item-access`, null, true, true);
      if (!dialog.isConnected) return;
      renderMembers(response, false);
      body.append(searchLabel, search, list, empty);
      status.textContent = `已单独授权 ${selections.size} 人。`;
      save.disabled = false;
    } catch (error) {
      if (dialog.isConnected) {
        status.textContent = "加载失败：" + (error.message || "请关闭窗口后重试。");
        status.setAttribute("role", "alert");
      }
    }
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (saving || save.disabled || !userId) return;
      saving = true;
      const controls = [...body.querySelectorAll("input, select")];
      const disabledBeforeSave = controls.map((input) => input.disabled);
      controls.forEach((input) => { input.disabled = true; });
      save.disabled = cancel.disabled = true;
      status.textContent = "正在保存单项权限…";
      try {
        const response = await saveItemAccess(row, selections, userId, firstValueFrom);
        if (!dialog.isConnected) return;
        renderMembers(response, true);
        search.disabled = false;
        saving = false;
        cancel.disabled = false;
        cancel.textContent = "完成";
        status.textContent = response.needsRefresh ? "权限已保存，请刷新页面同步本机缓存。" : "单项权限已保存。";
        cancel.focus();
      } catch (error) {
        if (!dialog.isConnected) return;
        saving = false;
        controls.forEach((input, index) => { input.disabled = disabledBeforeSave[index]; });
        save.disabled = cancel.disabled = false;
        status.textContent = "保存失败：" + (error.message || "请稍后重试。");
        status.setAttribute("role", "alert");
      }
    });
  }

  function schedule() {
    if (!win || scheduled) return;
    scheduled = true;
    win.requestAnimationFrame(() => {
      scheduled = false;
      updateLayout();
      updateAdminListLayout();
      renderVaultSearch();
      renderCipherRows();
      for (const state of memberSelectors.values()) renderMemberCollectionSelector(state);
      for (const state of dialogs.values()) {
        if (state.panel && state.error && !state.collections) {
          const status = state.panel.querySelector("[data-vw-load]");
          const message = "子集合加载失败，请重新打开窗口。";
          if (status && status.textContent !== message) {
            status.textContent = message;
            state.panel.setAttribute("role", "alert");
          }
        }
        if (state.panel && state.collections && !state.panel.querySelector(".vw-access-tree")) {
          state.panel.remove();
          state.panel = undefined;
        }
        renderDialog(state);
      }
    });
  }

  function start(windowObject) {
    win = windowObject;
    new win.MutationObserver(schedule).observe(win.document.documentElement, { childList: true, subtree: true });
    win.document.addEventListener("click", (event) => {
      const target = event.target instanceof win.Element ? event.target : event.target?.parentElement;
      const statusFilter = target?.closest(".vw-admin-list-controls bit-toggle");
      if (statusFilter) {
        win.setTimeout(() => {
          const main = statusFilter.closest("main");
          if (!main) return;
          clearSearchInputs(main);
          main.scrollTop = 0;
          main.dispatchEvent(new win.Event("scroll"));
        }, 0);
        return;
      }
      if (!target?.closest(
        'app-vault-filter .filter-button, app-organization-vault-filter .filter-button,' +
        'app-vault-header a:not(.vw-vault-search-expand), app-org-vault-header a:not(.vw-vault-search-expand),' +
        '.vw-results-pane tr[appvaultcollectionrow] button[bitlink]')) return;
      // Let RouterLink handle this click before a form update can recreate its row.
      win.setTimeout(() => {
        for (const input of searchInputs()) {
          if (!input.value) continue;
          input.value = "";
          input.dispatchEvent(new win.Event("input", { bubbles: true }));
        }
      }, 0);
    }, true);
    win.document.addEventListener("input", (event) => {
      const input = event.target;
      if (input?.closest?.("app-vault-filter, app-organization-vault-filter, app-org-vault-header")) schedule();
      if (!input?.matches?.('.vw-admin-list-header bit-search input[name="searchText"]')) return;
      const main = input.closest("main");
      if (main) {
        main.scrollTop = 0;
        main.dispatchEvent(new win.Event("scroll"));
      }
    }, true);
    win.addEventListener("hashchange", schedule);
    win.addEventListener("resize", schedule);
    schedule();
  }

  return { start, registerScrollHost, unregisterScrollHost, registerCollectionDialog,
    loginImportPlaceholder, parseLoginText, planLoginImport, importLoginText, importPersonal,
    importDestination, resetImportTarget, collectionImportTarget, openCollectionImport, setupCollectionImport, scopedLoginImport,
    collectionTemplate, missingChildren, applyCollectionTemplate,
    canEditDescendantReaders, saveDescendantReaders, keepReaderDraft,
    saveCollection, createCollection, importOrganization, collectionPathError, nestedCollectionTraverse,
    planCollectionUpdate, accessDelta, applyDelta, isDescendant, navigationKey,
    addCollectionRelations, readerChanges, rememberCollectionSnapshot,
    searchMatchesInput, collectionSearchFilter, searchVaultCiphers, searchVaultCollections,
    searchOrganizationVaultCiphers, vaultQuery, vaultSearchPresentation,
    descendantRows, selectionState, toggleSelection, revocationCandidates,
    cloneSourceWithoutItemAccess, itemGrants, itemAccessLabels, openItemAccess, saveItemAccess,
    memberCollectionRows, planMemberCollectionAccess, applyMemberCollectionAccess,
    registerMemberCollectionSelector, unregisterMemberCollectionSelector,
    registerCipherRow, unregisterCipherRow, canAssignItemAccess };
});
