import type { GlobalConfig } from 'payload'
import { publicAccess, editorAccess } from '../access/roles'

type HeaderPageRef = { id?: unknown } | string | number | null | undefined

interface HeaderNestedChild {
  page?: HeaderPageRef
  childItems?: HeaderNestedChild[]
  [key: string]: unknown
}

interface HeaderNavItemDraft {
  children?: HeaderNestedChild[]
  [key: string]: unknown
}

interface HeaderDraft {
  navItems?: HeaderNavItemDraft[]
  [key: string]: unknown
}

interface PayloadLike {
  find: (args: { collection: 'pages'; limit: number; depth: number }) => Promise<{ docs: Array<{ id: unknown }> }>
}

async function sanitizeHeaderChildPageRefs(data: HeaderDraft | null | undefined, payload: PayloadLike) {
  if (!data || !Array.isArray(data.navItems)) return data

  const pages = await payload.find({ collection: 'pages', limit: 1000, depth: 0 })
  const validPageIds = new Set(pages.docs.map((doc) => String(doc.id)))

  const isValidPageRef = (pageRef: HeaderPageRef) => {
    if (!pageRef) return false
    if (typeof pageRef === 'object' && 'id' in pageRef) return validPageIds.has(String(pageRef.id))
    return validPageIds.has(String(pageRef))
  }

  const sanitizeNestedChildren = (children: unknown): HeaderNestedChild[] => {
    if (!Array.isArray(children)) return []

    return children
      .filter((child): child is HeaderNestedChild => {
        if (!child || typeof child !== 'object') return false
        return isValidPageRef((child as HeaderNestedChild).page)
      })
      .map((child) => ({
        ...child,
        childItems: sanitizeNestedChildren(child?.childItems),
      }))
  }

  data.navItems = data.navItems.map((item) => {
    if (!Array.isArray(item?.children)) return item

    return {
      ...item,
      children: sanitizeNestedChildren(item.children),
    }
  })

  return data
}

export const Header: GlobalConfig = {
  slug: 'header',
  label: 'Header',
  hooks: {
    beforeChange: [
      async ({ data, req }) => sanitizeHeaderChildPageRefs(data, req.payload),
    ],
  },
  access: {
    read: publicAccess,
    update: editorAccess,
  },
  fields: [
    // ── Top Bar (optional) ──
    {
      type: 'group',
      name: 'topBar',
      label: 'Top Bar (Optional)',
      admin: {
        description: 'Slim bar above the main header for announcements, contact info, etc.',
      },
      fields: [
        {
          name: 'enabled',
          type: 'checkbox',
          defaultValue: false,
        },
        {
          name: 'text',
          type: 'text',
          admin: {
            condition: (_, siblingData) => siblingData?.enabled,
            description: 'e.g. "Welcome to SamarthX National Portal"',
          },
        },
        {
          name: 'backgroundColor',
          type: 'text',
          defaultValue: '#1E3A5F',
          admin: {
            condition: (_, siblingData) => siblingData?.enabled,
            components: {
              Field: '@/components/admin/ColorPickerField#ColorPickerField',
            },
            description: 'Pick top bar background color',
          },
        },
      ],
    },

    // ── Left Logo (Organization) ──
    {
      type: 'group',
      name: 'leftLogo',
      label: 'Left Logo (Organization)',
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
        },
        {
          name: 'url',
          type: 'text',
          defaultValue: '/',
          admin: {
            description: 'Link when logo is clicked',
          },
        },
        {
          name: 'height',
          type: 'number',
          defaultValue: 50,
          admin: {
            description: 'Logo height in pixels (width auto-scales)',
          },
        },
        {
          name: 'maxWidth',
          type: 'number',
          defaultValue: 200,
          admin: {
            description: 'Maximum logo width in pixels',
          },
        },
      ],
    },

    // ── Center Logo (Ministry / State) ──
    {
      type: 'group',
      name: 'centerLogo',
      label: 'Center Logo (Ministry / State)',
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
        },
        {
          name: 'title',
          type: 'text',
          admin: {
            description: 'Text displayed below/beside the center logo (e.g. "Ministry of Education")',
          },
        },
        {
          name: 'subtitle',
          type: 'text',
          admin: {
            description: 'Secondary text (e.g. "Government of India")',
          },
        },
        {
          name: 'url',
          type: 'text',
          admin: {
            description: 'Link when center logo is clicked',
          },
        },
        {
          name: 'height',
          type: 'number',
          defaultValue: 60,
          admin: {
            description: 'Logo height in pixels (width auto-scales)',
          },
        },
        {
          name: 'maxWidth',
          type: 'number',
          defaultValue: 300,
          admin: {
            description: 'Maximum logo width in pixels',
          },
        },
      ],
    },

    // ── Search Bar ──
    {
      type: 'group',
      name: 'searchBar',
      label: 'Search Bar',
      fields: [
        {
          name: 'enabled',
          type: 'checkbox',
          defaultValue: true,
        },
        {
          name: 'placeholder',
          type: 'text',
          defaultValue: 'Search...',
          admin: {
            condition: (_, siblingData) => siblingData?.enabled,
          },
        },
      ],
    },

    // ── Navigation ──
    {
      name: 'navAlignment',
      type: 'select',
      label: 'Navigation Alignment',
      defaultValue: 'center',
      options: [
        { label: 'Left', value: 'left' },
        { label: 'Center', value: 'center' },
        { label: 'Right', value: 'right' },
      ],
      admin: {
        description: 'Controls desktop navigation alignment in the header bar.',
      },
    },
    {
      name: 'navItems',
      type: 'array',
      label: 'Navigation Items',
      fields: [
        {
          name: 'label',
          type: 'text',
          required: true,
        },
        {
          name: 'url',
          type: 'text',
          admin: {
            description: 'Link URL (leave blank if this item has submenu children)',
          },
        },
        {
          name: 'isVisible',
          type: 'checkbox',
          defaultValue: true,
          label: 'Is Visible',
          admin: {
            description: 'Hide this menu item on the public site without deleting it.',
          },
        },
        {
          name: 'children',
          type: 'array',
          label: 'Submenu Items',
          admin: {
            description: 'Add dropdown/submenu items under this menu item',
            initCollapsed: true,
          },
          fields: [
            {
              name: 'page',
              type: 'relationship',
              relationTo: 'pages',
              required: true,
              admin: {
                description: 'Select a page to link to',
              },
            },
            {
              name: 'label',
              type: 'text',
              admin: {
                description: 'Override label (uses page title if blank)',
              },
            },
            {
              name: 'isVisible',
              type: 'checkbox',
              defaultValue: true,
              label: 'Is Visible',
              admin: {
                description: 'Hide this submenu item on the public site without deleting it.',
              },
            },
            {
              name: 'childItems',
              type: 'array',
              label: 'Child Submenu Items',
              admin: {
                description: 'Add one more nested level under this submenu item.',
                initCollapsed: true,
              },
              fields: [
                {
                  name: 'page',
                  type: 'relationship',
                  relationTo: 'pages',
                  required: true,
                  admin: {
                    description: 'Select a page to link to',
                  },
                },
                {
                  name: 'label',
                  type: 'text',
                  admin: {
                    description: 'Override label (uses page title if blank)',
                  },
                },
                {
                  name: 'isVisible',
                  type: 'checkbox',
                  defaultValue: true,
                  label: 'Is Visible',
                  admin: {
                    description: 'Hide this nested submenu item on the public site without deleting it.',
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      name: 'navSyncHiddenPageUrls',
      type: 'array',
      admin: {
        hidden: true,
      },
      fields: [
        {
          name: 'url',
          type: 'text',
          required: true,
        },
      ],
    },
    {
      name: 'navSyncLastSyncedPageUrls',
      type: 'array',
      admin: {
        hidden: true,
      },
      fields: [
        {
          name: 'url',
          type: 'text',
          required: true,
        },
      ],
    },

    // ── CTA Button ──
    {
      type: 'group',
      name: 'ctaButton',
      label: 'CTA Button',
      fields: [
        {
          name: 'enabled',
          type: 'checkbox',
          defaultValue: false,
        },
        {
          name: 'label',
          type: 'text',
          admin: {
            condition: (_, siblingData) => siblingData?.enabled,
          },
        },
        {
          name: 'url',
          type: 'text',
          admin: {
            condition: (_, siblingData) => siblingData?.enabled,
          },
        },
      ],
    },
  ],
}
