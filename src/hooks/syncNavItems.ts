import type { CollectionAfterChangeHook, CollectionAfterDeleteHook } from 'payload'

interface SyncPageDoc {
  id: number | string
  slug: string
  title: string
}

async function syncNavToHeader(payload: any) {
  // 1. Fetch current header to preserve manual items and submenus
  const header = await payload.findGlobal({ slug: 'header', depth: 0 })
  const existingNav = header.navItems || []
  const hiddenPageUrls: Set<string> = new Set(
    (header.navSyncHiddenPageUrls || [])
      .map((item: { url?: string }) => item?.url)
      .filter((url: unknown): url is string => typeof url === 'string' && url.length > 0),
  )
  const lastSyncedPageUrls: Set<string> = new Set(
    (header.navSyncLastSyncedPageUrls || [])
      .map((item: { url?: string }) => item?.url)
      .filter((url: unknown): url is string => typeof url === 'string' && url.length > 0),
  )

  // 2. Fetch all pages so we can distinguish between page links and manual external links
  const allPages = await payload.find({ collection: 'pages', limit: 1000, depth: 0 })
  const allPageDocs = allPages.docs as SyncPageDoc[]
  const allPageIds = new Set(allPageDocs.map((p) => p.id))
  const pageIdToUrl = new Map(
    allPageDocs.map((p) => [String(p.id), p.slug === 'home' ? '/' : `/${p.slug}`] as const),
  )
  const allPageUrls = new Set(allPageDocs.map((p) => p.slug === 'home' ? '/' : `/${p.slug}`))

  // 3. Filter out existing nav items that belong to pages (we will rebuild them). 
  // This leaves behind completely manual/external links so they don't get deleted!
  const manualNavItems = existingNav.filter((item: any) => !allPageUrls.has(item.url))

  const isValidPageRef = (pageRef: any) => {
    if (typeof pageRef === 'number') return allPageIds.has(pageRef)
    if (typeof pageRef === 'string') return allPageIds.has(Number(pageRef)) || allPageIds.has(pageRef)
    if (pageRef && typeof pageRef === 'object' && 'id' in pageRef) return allPageIds.has(pageRef.id)
    return false
  }

  const sanitizeChildren = (children: any[] | null | undefined): any[] => {
    if (!Array.isArray(children)) return []

    return children
      .filter((child) => isValidPageRef(child?.page))
      .map((child) => ({
        ...child,
        childItems: sanitizeChildren(child?.childItems),
      }))
  }

  const collectChildPageUrls = (children: any[] | null | undefined, result: Set<string>) => {
    if (!Array.isArray(children)) return

    for (const child of children) {
      const pageRef = child?.page
      const pageId =
        typeof pageRef === 'number'
          ? String(pageRef)
          : typeof pageRef === 'string'
            ? pageRef
            : pageRef && typeof pageRef === 'object' && 'id' in pageRef
              ? String(pageRef.id)
              : null

      if (pageId && pageIdToUrl.has(pageId)) {
        result.add(pageIdToUrl.get(pageId) as string)
      }

      collectChildPageUrls(child?.childItems, result)
    }
  }

  // 4. Fetch the pages that SHOULD be in the nav
  const activePages = await payload.find({
    collection: 'pages',
    where: { showInNav: { equals: true }, status: { equals: 'published' } },
    sort: ['navOrder', 'createdAt'],
    limit: 1000,
    depth: 0
  })
  const activePageDocs = activePages.docs as SyncPageDoc[]
  const activePageUrls: Set<string> = new Set(
    activePageDocs.map((page) => (page.slug === 'home' ? '/' : `/${page.slug}`)),
  )

  // Detect page links removed manually from Header nav after previous sync and persist them as hidden.
  const currentPageUrlsInNav: Set<string> = new Set(
    existingNav
      .map((item: any) => item?.url)
      .filter((url: unknown): url is string => typeof url === 'string' && activePageUrls.has(url)),
  )

  for (const url of lastSyncedPageUrls) {
    if (activePageUrls.has(url) && !currentPageUrlsInNav.has(url)) {
      hiddenPageUrls.add(url)
    }
  }

  // If admin adds a previously hidden page URL back manually, unhide it.
  for (const url of currentPageUrlsInNav) {
    hiddenPageUrls.delete(url)
  }

  // If a page is newly eligible for sync, do not keep stale hidden state.
  for (const url of activePageUrls) {
    if (!lastSyncedPageUrls.has(url)) {
      hiddenPageUrls.delete(url)
    }
  }

  // Keep hidden list clean by retaining only currently active page URLs.
  const nextHiddenUrls = [...hiddenPageUrls].filter((url) => activePageUrls.has(url))
  const nextHiddenSet = new Set(nextHiddenUrls)

  // 5. Build page links from active pages, preserving submenu children from existing nav items.
  const activePageByUrl = new Map(
    activePageDocs.map((page) => [page.slug === 'home' ? '/' : `/${page.slug}`, page] as const),
  )
  const childPageUrls = new Set<string>()
  for (const item of existingNav) {
    collectChildPageUrls(item?.children, childPageUrls)
  }

  const buildPageNavItem = (url: string) => {
    const page = activePageByUrl.get(url)
    if (!page) return null
    const previousItem = existingNav.find((item: any) => item.url === url)

    return {
      label: page.title,
      url,
      isVisible: previousItem?.isVisible !== false,
      children: sanitizeChildren(previousItem?.children),
    }
  }

  // Preserve the current admin-defined order as much as possible.
  // Existing manual links stay where they are, active page links are refreshed in place,
  // inactive page links are removed, and newly eligible pages are appended.
  const navItems: any[] = []
  const includedPageUrls = new Set<string>()

  for (const item of existingNav) {
    const url = item?.url
    if (typeof url === 'string' && activePageByUrl.has(url)) {
      if (!nextHiddenSet.has(url) && !childPageUrls.has(url)) {
        const nextPageItem = buildPageNavItem(url)
        if (nextPageItem) {
          navItems.push(nextPageItem)
          includedPageUrls.add(url)
        }
      }
      continue
    }

    // Remove stale page links for pages that are no longer eligible for nav sync.
    if (typeof url === 'string' && allPageUrls.has(url) && !activePageByUrl.has(url)) {
      continue
    }

    navItems.push(item)
  }

  // Auto-add new pages that should appear in nav but aren't present yet.
  for (const page of activePageDocs) {
    const url = page.slug === 'home' ? '/' : `/${page.slug}`
    if (nextHiddenSet.has(url) || includedPageUrls.has(url) || childPageUrls.has(url)) continue

    const nextPageItem = buildPageNavItem(url)
    if (nextPageItem) {
      navItems.push(nextPageItem)
      includedPageUrls.add(url)
    }
  }

  const syncedPageUrls = navItems
    .map((item: any) => item?.url)
    .filter((url: unknown): url is string => typeof url === 'string' && activePageByUrl.has(url))

  await payload.updateGlobal({
    slug: 'header',
    data: {
      navItems,
      navSyncHiddenPageUrls: nextHiddenUrls.map((url) => ({ url })),
      navSyncLastSyncedPageUrls: syncedPageUrls.map((url) => ({ url })),
    },
    overrideAccess: true,
  })
}

export const syncNavAfterChange: CollectionAfterChangeHook = async ({ req }) => {
  try {
    await syncNavToHeader(req.payload)
  } catch (err) {
    req.payload.logger.error(`Failed to sync nav after change: ${err}`)
  }
}

export const syncNavAfterDelete: CollectionAfterDeleteHook = async ({ req }) => {
  try {
    await syncNavToHeader(req.payload)
  } catch (err) {
    req.payload.logger.error(`Failed to sync nav after delete: ${err}`)
  }
}
