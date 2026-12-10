'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Loader2, Package, Plus, Trash2, Edit, BarChart3, FileText, RotateCcw, X, Sparkles } from 'lucide-react';
import ConfirmationModal from '@/components/ui/ConfirmationModal';
import dynamic from 'next/dynamic';
import AdminLayout from '@/components/admin/AdminLayout';
import KPICard from '@/components/admin/KPICard';
import { formatPrice, formatDiscountedPrice } from '@/lib/format';
import { formatUsd } from '@/lib/currency';

const RichTextEditor = dynamic(() => import('@/components/ui/RichTextEditor'), { ssr: false });

interface Resource {
  _id: string;
  title: string;
  description: string;
  price: number;
  priceUsd?: number | null;
  discount?: number;
  images?: string[];
  thumbnail?: string;
  thumbnailUrl?: string;
  image?: string;
  imageUrl?: string;
  category: string;
  linkType?: string;
  linkUrl?: string;
  sampleUrl?: string;
  bundleResourceIds?: string[];
  status?: 'draft' | 'published';
  deletedAt?: string | null;
  createdAt?: string;
}

interface Category {
  _id: string;
  name: string;
  description?: string;
}

interface ResourceMetrics { totalOpens: number; uniqueUsers: number; buyers: number; }
interface ResourceAnalytics {
  resource: { title: string; isFree: boolean };
  summary: { totalOpens: number; uniqueUsers: number; buyers: number; buyersWhoOpened: number };
  accesses: { userId: string; name?: string; email?: string; opens: number; firstOpenedAt: string; lastOpenedAt: string; sources?: string[] }[];
  buyers: { _id: string; name?: string; email?: string; purchasedAt?: string; amount?: number }[];
}

function ResourcesPageContent() {
  const searchParams = useSearchParams();
  const createEmptyNewResource = () => ({
    title: '',
    description: '',
    price: '',
    priceUsd: '',
    discount: '',
    images: [] as string[],
    imageFiles: [] as File[],
    tempImageUrl: '',
    uploadingImage: false,
    linkType: 'google_drive' as 'google_drive' | 'notion' | 'docs',
    linkUrl: '',
    category: '',
    sampleUrl: '',
    isBundle: false,
    bundleResourceIds: [] as string[],
  });
  const [resources, setResources] = useState<Resource[]>([]);
  const [resourceMetrics, setResourceMetrics] = useState<Record<string, ResourceMetrics>>({});
  const [resourceAnalytics, setResourceAnalytics] = useState<ResourceAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsResourceId, setAnalyticsResourceId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingResource, setEditingResource] = useState<Resource | null>(null);
  const [addingResource, setAddingResource] = useState(false);
  const [deleteLoading, setDeleteLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newImageInputType, setNewImageInputType] = useState<'url' | 'upload'>('url');
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);
  const [newResource, setNewResource] = useState(createEmptyNewResource());
  const [deleteConfirmModal, setDeleteConfirmModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<{ type: 'resource', id: string } | null>(null);
  const [discountType, setDiscountType] = useState<'percentage' | 'fixed'>('percentage');
  const [resourceAccess, setResourceAccess] = useState<'free' | 'paid'>('paid');
  const [bundleSearch, setBundleSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'paid' | 'free'>('newest');
  const [showTrashModal, setShowTrashModal] = useState(false);
  const [trashItems, setTrashItems] = useState<Resource[]>([]);
  const [trashLoading, setTrashLoading] = useState(false);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [autoDeleteDays, setAutoDeleteDays] = useState(0);
  const [savingTrashSetting, setSavingTrashSetting] = useState(false);
  const [deletingForeverId, setDeletingForeverId] = useState<string | null>(null);
  const submitStatusRef = useRef<'draft' | 'published'>('published');
  const [analyticsTimeFilter, setAnalyticsTimeFilter] = useState<'all' | '7days' | '30days' | '90days'>('all');
  const searchQuery = (searchParams.get('search') || '').trim().toLowerCase();
  const filteredResources = resources
    .filter((resource) => (statusFilter === 'all' ? true : (resource.status || 'published') === statusFilter))
    // "Only paid" / "Only free" keep just that kind of resource.
    .filter((resource) => {
      if (sortBy === 'paid') return resource.price > 0;
      if (sortBy === 'free') return resource.price === 0;
      return true;
    })
    .filter((resource) =>
      searchQuery
        ? `${resource.title} ${resource.category} ${resource.description}`.toLowerCase().includes(searchQuery)
        : true
    )
    .slice()
    .sort((a, b) => {
      const aTime = new Date(a.createdAt || 0).getTime();
      const bTime = new Date(b.createdAt || 0).getTime();
      return sortBy === 'oldest' ? aTime - bTime : bTime - aTime;
    });
  const draftCount = resources.filter((resource) => resource.status === 'draft').length;

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [resourcesRes, categoriesRes, analyticsRes] = await Promise.all([
          fetch('/api/resources'),
          fetch('/api/categories'),
          fetch('/api/admin/resources/analytics'),
        ]);

        const resourcesData = await resourcesRes.json();
        const categoriesData = await categoriesRes.json();
        const analyticsData = await analyticsRes.json();

        setResources(resourcesData.resources || []);
        setCategories(categoriesData.categories || []);
        setResourceMetrics(analyticsRes.ok ? analyticsData.metrics || {} : {});
      } catch (err) {
        console.error('Failed to fetch data:', err);
        setError('Failed to load data');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

  // Unsaved work guard: the browser asks before a reload or tab close.
  const isDirty =
    showAddModal &&
    Boolean(
      newResource.title.trim() ||
      newResource.description.trim() ||
      newResource.images.length > 0 ||
      newResource.linkUrl.trim() ||
      newResource.price ||
      newResource.category
    );

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  // Lock the page behind an open popup so it does not scroll.
  useEffect(() => {
    const popupOpen = showAddModal || showTrashModal || !!resourceAnalytics || analyticsLoading;
    if (!popupOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [showAddModal, showTrashModal, resourceAnalytics, analyticsLoading]);

  const closeAddModal = () => {
    setShowAddModal(false);
    setEditingResource(null);
    setNewResource(createEmptyNewResource());
    setNewImageInputType('url');
    setResourceAccess('paid');
    setError(null);
    submitStatusRef.current = 'published';
  };

  const handleDeleteResource = async (id: string) => {
    setItemToDelete({ type: 'resource', id });
    setDeleteConfirmModal(true);
  };

  const openTrash = async () => {
    setShowTrashModal(true);
    setTrashLoading(true);
    try {
      const response = await fetch('/api/admin/resources/trash');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to load deleted resources.');
      setTrashItems(data.resources || []);
      setAutoDeleteDays(Number(data.autoDeleteDays) || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load deleted resources.');
    } finally {
      setTrashLoading(false);
    }
  };

  const restoreResource = async (id: string) => {
    setRestoringId(id);
    try {
      const response = await fetch('/api/admin/resources/trash', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to restore resource.');
      setTrashItems((items) => items.filter((item) => item._id !== id));
      if (data.resource) {
        setResources((current) => [data.resource, ...current.filter((r) => r._id !== id)]);
      }
      setStatusFilter('draft');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore resource.');
    } finally {
      setRestoringId(null);
    }
  };

  const saveAutoDeleteDays = async (days: number) => {
    const previous = autoDeleteDays;
    setAutoDeleteDays(days);
    setSavingTrashSetting(true);
    try {
      const response = await fetch('/api/admin/resources/trash', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ autoDeleteDays: days }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to save setting.');
    } catch (err) {
      setAutoDeleteDays(previous);
      setError(err instanceof Error ? err.message : 'Failed to save setting.');
    } finally {
      setSavingTrashSetting(false);
    }
  };

  const deleteForever = async (id: string, title: string) => {
    if (!window.confirm(`Delete "${title}" forever? This cannot be undone.`)) return;
    setDeletingForeverId(id);
    try {
      const response = await fetch('/api/admin/resources/trash', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to delete resource.');
      setTrashItems((items) => items.filter((item) => item._id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete resource.');
    } finally {
      setDeletingForeverId(null);
    }
  };

  const emptyTrash = async () => {
    if (!window.confirm('Delete every item in the recycle bin forever? This cannot be undone.')) return;
    setTrashLoading(true);
    try {
      const response = await fetch('/api/admin/resources/trash', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to empty the recycle bin.');
      setTrashItems([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to empty the recycle bin.');
    } finally {
      setTrashLoading(false);
    }
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;

    try {
      setDeleteLoading(itemToDelete.id);
      const response = await fetch(`/api/resources/${itemToDelete.id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to delete resource.');
      setResources(resources.filter((r) => r._id !== itemToDelete.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete resource');
    } finally {
      setDeleteLoading(null);
      setItemToDelete(null);
      setDeleteConfirmModal(false);
    }
  };

  const handleEditResource = (resource: Resource) => {
    console.log('Editing resource:', resource);
    submitStatusRef.current = resource.status === 'draft' ? 'draft' : 'published';
    setError(null);
    setEditingResource(resource);
    setResourceAccess(resource.price === 0 ? 'free' : 'paid');
    
    // Initialize images with backward compatibility - check multiple possible field names
    const initialImages = resource.images && resource.images.length > 0 
      ? resource.images 
      : (resource.thumbnail 
        ? [resource.thumbnail] 
        : (resource.thumbnailUrl 
          ? [resource.thumbnailUrl] 
          : (resource.image 
            ? [resource.image] 
            : (resource.imageUrl ? [resource.imageUrl] : []))));
    
    console.log('Initial images loaded:', initialImages);
    
    setNewResource({
      title: resource.title,
      description: resource.description,
      price: resource.price.toString(),
      priceUsd: resource.priceUsd ? resource.priceUsd.toString() : '',
      discount: resource.discount?.toString() || '',
      images: initialImages,
      imageFiles: [],
      tempImageUrl: '',
      uploadingImage: false,
      linkType: (resource.linkType || 'google_drive') as 'google_drive' | 'notion' | 'docs',
      linkUrl: resource.linkUrl || '',
      category: resource.category,
      sampleUrl: resource.sampleUrl || '',
      isBundle: (resource.bundleResourceIds?.length ?? 0) > 0,
      bundleResourceIds: resource.bundleResourceIds || [],
    });
    setDiscountType('percentage');
    setBundleSearch('');
    setShowAddModal(true);
  };

  const viewResourceAnalytics = async (resourceId: string) => {
    setAnalyticsLoading(true);
    setAnalyticsResourceId(resourceId);
    setResourceAnalytics(null);
    setAnalyticsTimeFilter('all');
    try {
      const response = await fetch(`/api/admin/resources/${resourceId}/analytics`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to load analytics');
      setResourceAnalytics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const viewResourceAnalyticsWithFilter = async (resourceId: string, filter: 'all' | '7days' | '30days' | '90days') => {
    setAnalyticsLoading(true);
    setAnalyticsTimeFilter(filter);
    try {
      const url = `/api/admin/resources/${resourceId}/analytics${filter !== 'all' ? `?filter=${filter}` : ''}`;
      const response = await fetch(url);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to load analytics');
      setResourceAnalytics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setAnalyticsLoading(false);
    }
  };

  const handleImageUpload = async (files: File[]) => {
    if (files.length === 0) return;

    const remaining = Math.max(0, 10 - newResource.images.length);
    const selected = files.slice(0, remaining);
    if (selected.length === 0) {
      setError('Maximum 10 images allowed.');
      return;
    }
    if (files.length > remaining) {
      setError(`Only ${remaining} more image${remaining === 1 ? '' : 's'} can be added (maximum 10).`);
    } else {
      setError(null);
    }

    setNewResource((current) => ({ ...current, uploadingImage: true }));
    setUploadProgress({ done: 0, total: selected.length });

    const uploaded: string[] = [];
    try {
      for (let i = 0; i < selected.length; i++) {
        const formData = new FormData();
        formData.append('file', selected[i]);

        const response = await fetch('/api/admin/upload', {
          method: 'POST',
          body: formData,
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || `Failed to upload ${selected[i].name}`);
        }

        const data = await response.json();
        if (data.secure_url) uploaded.push(data.secure_url);
        setUploadProgress({ done: i + 1, total: selected.length });
      }

      setNewResource((current) => ({
        ...current,
        images: [...current.images, ...uploaded],
        uploadingImage: false,
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload image');
      setNewResource((current) => ({
        ...current,
        images: [...current.images, ...uploaded],
        uploadingImage: false,
      }));
    } finally {
      setUploadProgress(null);
    }
  };

  const handleAddResource = async (e: React.FormEvent) => {
    e.preventDefault();
    const status = submitStatusRef.current;

    if (newResource.uploadingImage) {
      setError('Please wait for the image upload to finish.');
      return;
    }
    if (status === 'draft') {
      // A draft only needs a title; everything else can come later.
      if (!newResource.title.trim()) {
        setError('Please add a title before saving the draft.');
        return;
      }
    } else {
      if (newResource.images.length === 0) {
        setError('Please add at least one image.');
        return;
      }
      if (newResource.images.length > 10) {
        setError('Maximum 10 images allowed.');
        return;
      }
      if (!newResource.linkUrl && (!newResource.isBundle || newResource.bundleResourceIds.length === 0)) {
        setError('Add a delivery link, or select bundle contents to create a combo pack.');
        return;
      }
      if (newResource.isBundle && newResource.bundleResourceIds.length === 0) {
        setError('Select at least one resource to include in the bundle.');
        return;
      }
    }
    setAddingResource(true);
    setError(null);

    try {
      const isEditing = editingResource !== null;
      const url = isEditing ? `/api/resources/${editingResource._id}` : '/api/resources';
      const method = isEditing ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: newResource.title,
          description: newResource.description,
          images: newResource.images,
                            price: resourceAccess === 'free' ? 0 : (parseFloat(newResource.price) || 0),
          priceUsd: resourceAccess === 'free' || !newResource.priceUsd ? null : parseFloat(newResource.priceUsd),
          discount: resourceAccess === 'free' ? 0 : (newResource.discount ? parseFloat(newResource.discount) : 0),
          linkType: newResource.linkType,
          linkUrl: newResource.linkUrl,
          category: newResource.isBundle ? 'Bundles' : newResource.category,
          sampleUrl: newResource.sampleUrl || undefined,
          bundleResourceIds: newResource.isBundle ? newResource.bundleResourceIds : [],
          status,
        }),
      });

      console.log('Sending images:', newResource.images);

      if (!response.ok) {
        const data = await response.json();
        alert(data.error || (isEditing ? 'Failed to update resource' : 'Failed to create resource'));
        throw new Error(data.error || (isEditing ? 'Failed to update resource' : 'Failed to create resource'));
      }

      const data = await response.json();
      console.log('Response data:', data.resource);
      if (isEditing) {
        setResources(resources.map((r) => (r._id === editingResource._id ? data.resource : r)));
        console.log('Updated local resources state');
      } else {
        setResources([data.resource, ...resources]);
      }
      setShowAddModal(false);
      setEditingResource(null);
      setNewResource(createEmptyNewResource());
      setResourceAccess('paid');
      setNewImageInputType('url');
      submitStatusRef.current = 'published';
    } catch (err) {
      setError(err instanceof Error ? err.message : (editingResource ? 'Failed to update resource' : 'Failed to create resource'));
    } finally {
      setAddingResource(false);
    }
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="grid min-h-[60vh] place-items-center" role="status" aria-label="Loading resources">
          <Loader2 className="h-10 w-10 animate-spin text-blue-600 dark:text-blue-400" />
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div>
            <h1 className="text-xl sm:text-3xl font-semibold text-gray-900 dark:text-gray-100 mb-1 sm:mb-2 tracking-tight">
              Resources
            </h1>
            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-400 font-normal">
              Manage your resources
            </p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <button
              onClick={openTrash}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-[11px] font-medium text-gray-700 dark:text-gray-300 transition-all hover:bg-gray-100 dark:hover:bg-slate-800 sm:gap-2 sm:px-4 sm:py-2.5 sm:text-sm"
            >
              <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>Recycle Bin</span>
            </button>
            <button
              onClick={() => { setEditingResource(null); setNewResource(createEmptyNewResource()); setResourceAccess('paid'); setError(null); submitStatusRef.current = 'published'; setShowAddModal(true); }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-500 hover:bg-blue-600 text-white font-medium text-[11px] px-2.5 py-2 sm:gap-2 sm:px-5 sm:py-2.5 sm:text-sm transition-all"
            >
              <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>Add Resource</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-red-700 dark:text-red-400">
            {error}
          </div>
        )}

        {/* Stats — compact 3-in-a-row strip on phones */}
        <div className="grid grid-cols-3 gap-2 sm:hidden">
          {[
            { label: 'Total', value: resources.length },
            { label: 'Published', value: resources.filter((r) => (r.status || 'published') === 'published').length },
            { label: 'Drafts', value: draftCount },
          ].map((stat) => (
            <div key={stat.label} className="rounded-lg border border-gray-200 bg-white p-2.5 text-center dark:border-gray-700 dark:bg-slate-900">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{stat.label}</p>
              <p className="mt-0.5 text-lg font-bold text-gray-900 dark:text-gray-100">{stat.value}</p>
            </div>
          ))}
        </div>

        {/* Stats Cards (larger screens) */}
        <div className="hidden max-w-2xl grid-cols-3 gap-4 sm:grid">
          <KPICard
            title="Total Resources"
            value={resources.length}
            icon={<Package className="h-5 w-5 lg:h-6 lg:w-6" />}
          />
          <KPICard
            title="Published"
            value={resources.filter((r) => (r.status || 'published') === 'published').length}
            icon={<Sparkles className="h-5 w-5 lg:h-6 lg:w-6" />}
          />
          <KPICard
            title="Drafts"
            value={draftCount}
            icon={<FileText className="h-5 w-5 lg:h-6 lg:w-6" />}
          />
        </div>

        {/* Resources Table */}
        <div className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900">
          <div className="flex flex-col gap-2 border-b border-gray-200 px-3 py-3 dark:border-gray-700 sm:flex-row sm:items-center sm:justify-between sm:gap-1 sm:px-5 sm:py-4">
            <div><h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">All resources</h2><p className="text-sm text-gray-600 dark:text-gray-400">Manage content, access and engagement in one place.</p></div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-2">
              <div className="grid w-full grid-cols-3 gap-1.5 sm:flex sm:w-auto sm:items-center sm:gap-2">
                {([['all', 'All'], ['published', 'Published'], ['draft', 'Drafts']] as const).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => setStatusFilter(value)}
                    className={`rounded-lg px-2 py-1.5 text-center text-[11px] font-semibold transition-colors sm:px-3 sm:text-xs ${statusFilter === value ? 'bg-blue-500 text-white' : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100 dark:bg-slate-800 dark:text-gray-300 dark:border-gray-700 dark:hover:bg-slate-700'}`}
                  >
                    {label}{value === 'draft' && draftCount > 0 ? ` (${draftCount})` : ''}
                  </button>
                ))}
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest' | 'paid' | 'free')}
                aria-label="Sort resources"
                className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-gray-700 dark:border-gray-700 dark:bg-slate-800 dark:text-gray-300 sm:w-auto sm:text-xs"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="paid">Only paid</option>
                <option value="free">Only free</option>
              </select>
            </div>
            {searchQuery && <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{filteredResources.length} result{filteredResources.length === 1 ? '' : 's'} for “{searchParams.get('search')}”</p>}
          </div>

          {filteredResources.length === 0 ? (
            <div className="p-16 text-center">
              <Package className="h-16 w-16 text-gray-400 dark:text-gray-600 mx-auto mb-4" />
              <p className="text-base text-gray-600 dark:text-gray-400">No resources found</p>
            </div>
          ) : (
          <>
            {/* Phones: compact cards instead of the wide table */}
            <div className="divide-y divide-gray-200 dark:divide-gray-700 lg:hidden">
              {filteredResources.map((resource) => (
                <div key={resource._id} className="flex gap-2.5 p-2.5">
                  <img
                    src={resource.images?.[0] || resource.thumbnail || resource.thumbnailUrl || resource.image || resource.imageUrl || '/placeholder.png'}
                    alt={resource.title}
                    className="h-14 w-14 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-1.5">
                      <p className="min-w-0 flex-1 truncate text-xs font-semibold text-gray-900 dark:text-gray-100">
                        {resource.title}
                      </p>
                      {resource.status === 'draft' && (
                        <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-700 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                          Draft
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-gray-500 dark:text-gray-400">
                      <span className="rounded-full bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                        {resource.category}
                      </span>
                      <span className="font-semibold text-gray-800 dark:text-gray-200">
                        {resource.price === 0 ? 'Free' : formatDiscountedPrice(resource.price, resource.discount || 0)}
                      </span>
                      <span>{resourceMetrics[resource._id]?.totalOpens ?? 0} opens</span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      <button
                        onClick={() => viewResourceAnalytics(resource._id)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-1 py-1 text-[10px] font-semibold text-blue-600 dark:border-gray-700 dark:bg-slate-800 dark:text-blue-400"
                      >
                        <BarChart3 className="h-3 w-3" />
                        Stats
                      </button>
                      <button
                        onClick={() => handleEditResource(resource)}
                        className="flex items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white px-1 py-1 text-[10px] font-semibold text-gray-700 dark:border-gray-700 dark:bg-slate-800 dark:text-gray-300"
                      >
                        <Edit className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        onClick={() => handleDeleteResource(resource._id)}
                        disabled={deleteLoading === resource._id}
                        className="flex items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-50 px-1 py-1 text-[10px] font-semibold text-red-600 disabled:opacity-50 dark:border-red-900 dark:bg-red-900/20 dark:text-red-400"
                      >
                        {deleteLoading === resource._id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Trash2 className="h-3 w-3" />
                        )}
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden max-h-[620px] overflow-auto lg:block">
              <table className="w-full min-w-[900px]">
                <thead className="sticky top-0 z-10 bg-gray-50 dark:bg-gray-800">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Resource
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Category
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Price
                    </th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Opens</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">Buyers</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white dark:bg-gray-900 divide-y divide-gray-200 dark:divide-gray-700">
                  {filteredResources.map((resource) => (
                    <tr key={resource._id} className="hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex items-center">
                          <img
                            src={resource.images?.[0] || resource.thumbnail || resource.thumbnailUrl || resource.image || resource.imageUrl || '/placeholder.png'}
                            alt={resource.title}
                            className="h-10 w-10 rounded-lg object-cover mr-3"
                          />
                          <div>
                            <div className="flex items-center gap-2 truncate max-w-[220px]">
                              <span className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                                {resource.title}
                              </span>
                              {resource.status === 'draft' && (
                                <span className="shrink-0 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:border-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                                  Draft
                                </span>
                              )}
                            </div>
                            <div 
                              className="text-xs text-gray-500 dark:text-gray-400 truncate max-w-[200px]"
                              dangerouslySetInnerHTML={{ 
                                __html: resource.description.replace(/<[^>]*>/g, '').substring(0, 60) 
                              }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="px-2 py-1 inline-flex text-xs leading-4 font-semibold rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 border border-blue-200 dark:border-blue-800">
                          {resource.category}
                        </span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100">
                        {resource.price === 0 ? (
                          <span className="inline-flex rounded-full bg-emerald-50 dark:bg-emerald-900/20 px-2 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800">Free</span>
                        ) : resource.discount && resource.discount > 0 ? (
                          <div>
                            <span className="line-through text-gray-400 dark:text-gray-500 mr-1 text-xs">₹{resource.price}</span>
                            <span className="text-blue-600 dark:text-blue-400 font-semibold text-sm">{formatDiscountedPrice(resource.price, resource.discount)}</span>
                            <span className="text-xs text-red-500 ml-1">({Math.round(resource.discount)}% off)</span>
                            {resource.priceUsd ? (
                              <span className="block text-xs text-slate-500 dark:text-gray-400">
                                International: {formatUsd(resource.priceUsd)}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <div>
                            <span className="text-sm">₹{resource.price}</span>
                            {resource.priceUsd ? (
                              <span className="block text-xs text-slate-500 dark:text-gray-400">International: {formatUsd(resource.priceUsd)}</span>
                            ) : null}
                          </div>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {resourceMetrics[resource._id]?.totalOpens ? <><span className="text-sm font-semibold text-gray-900 dark:text-gray-100">{resourceMetrics[resource._id].totalOpens}</span><span className="ml-1 text-xs text-gray-500 dark:text-gray-400">({resourceMetrics[resource._id].uniqueUsers} users)</span></> : <span className="text-sm text-gray-400 dark:text-gray-500">—</span>}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        {resource.price === 0 ? <span className="text-gray-400 dark:text-gray-500">—</span> : resourceMetrics[resource._id]?.buyers ? <span className="font-semibold text-gray-900 dark:text-gray-100 text-sm">{resourceMetrics[resource._id].buyers}</span> : <span className="text-gray-400 dark:text-gray-500">—</span>}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                        <button onClick={() => viewResourceAnalytics(resource._id)} className="mr-3 inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300" title="View analytics"><BarChart3 className="h-4 w-4" /><span className="hidden lg:inline">Analytics</span></button>
                        <button
                          onClick={() => handleEditResource(resource)}
                          className="text-blue-600 hover:text-blue-900 dark:text-blue-400 dark:hover:text-blue-300 mr-3"
                        >
                          <Edit className="h-4 w-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteResource(resource._id)}
                          disabled={deleteLoading === resource._id}
                          className="text-red-600 hover:text-red-900 dark:text-red-400 dark:hover:text-red-300 disabled:opacity-50"
                        >
                          {deleteLoading === resource._id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
          )}
        </div>
      </div>

      {/* Analytics Modal */}
      {(analyticsLoading || resourceAnalytics) && (
        <div className="fixed inset-0 z-[70] flex items-end bg-gray-900/45 p-0 sm:items-center sm:justify-center sm:p-6">
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white dark:bg-gray-900 shadow-2xl sm:max-w-4xl sm:rounded-3xl border border-gray-200 dark:border-gray-700">
            <div className="sticky top-0 z-10 flex items-start justify-between border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-5 py-5 sm:px-7">
              <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600 dark:text-blue-400">Resource analytics</p><h2 className="mt-1 text-xl font-bold text-gray-900 dark:text-gray-100">{resourceAnalytics?.resource.title || 'Loading analytics...'}</h2></div>
              <div className="flex items-center gap-2"><button onClick={() => { setResourceAnalytics(null); setAnalyticsLoading(false); setAnalyticsResourceId(null); }} className="rounded-full p-2 text-gray-500 dark:text-gray-400 transition-colors hover:bg-gray-100 dark:hover:bg-slate-800 hover:text-gray-900 dark:hover:text-white" aria-label="Close analytics"><Package className="h-5 w-5" /></button></div>
            </div>
            {analyticsLoading || !resourceAnalytics ? <div className="grid min-h-72 place-items-center"><Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" /></div> : <div className="p-5 sm:p-7 space-y-6">
              {/* Time Filter */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Time filter:</span>
                {(['all', '7days', '30days', '90days'] as const).map((filter) => (
                  <button
                    key={filter}
                    onClick={() => analyticsResourceId && viewResourceAnalyticsWithFilter(analyticsResourceId, filter)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${analyticsTimeFilter === filter ? 'bg-blue-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700'}`}
                  >
                    {filter === 'all' ? 'All time' : filter === '7days' ? '7 days' : filter === '30days' ? '30 days' : '90 days'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[['Total opens', resourceAnalytics.summary.totalOpens], ['Unique users', resourceAnalytics.summary.uniqueUsers], ['Buyers', resourceAnalytics.resource.isFree ? null : resourceAnalytics.summary.buyers], ['Buyers opened', resourceAnalytics.resource.isFree ? null : resourceAnalytics.summary.buyersWhoOpened]].map(([label, value]) => <div key={String(label)} className="rounded-lg border-none bg-gray-50 dark:bg-slate-800 p-4"><p className="text-xs font-semibold text-gray-500 dark:text-gray-400">{label}</p><p className="mt-1 text-2xl font-bold text-gray-900 dark:text-gray-100">{value ?? '—'}</p></div>)}
              </div>

              {/* User Access List */}
              <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-700">
                  <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Users Who Clicked ({resourceAnalytics.accesses.length})</h3>
                </div>
                {resourceAnalytics.accesses.length === 0 ? (
                  <div className="p-8 text-center text-sm text-gray-500 dark:text-gray-400">No clicks recorded yet</div>
                ) : (
                  <div className="max-h-[300px] overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-gray-50 dark:bg-slate-800">
                        <tr>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">User</th>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Email</th>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Clicks</th>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">First Click</th>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Last Click</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                        {resourceAnalytics.accesses.map((access, idx) => (
                          <tr key={idx} className="hover:bg-gray-100 dark:hover:bg-slate-800">
                            <td className="px-5 py-3 font-medium text-gray-900 dark:text-gray-100">{access.name || 'Anonymous'}</td>
                            <td className="px-5 py-3 text-gray-600 dark:text-gray-400">{access.email || '—'}</td>
                            <td className="px-5 py-3 font-semibold text-blue-600 dark:text-blue-400">{access.opens}</td>
                            <td className="px-5 py-3 text-gray-600 dark:text-gray-400 text-xs">{new Date(access.firstOpenedAt).toLocaleDateString()}</td>
                            <td className="px-5 py-3 text-gray-600 dark:text-gray-400 text-xs">{new Date(access.lastOpenedAt).toLocaleDateString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Buyers List */}
              {!resourceAnalytics.resource.isFree && resourceAnalytics.buyers.length > 0 && (
                <div className="rounded-lg border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-5 py-4 border-b border-gray-200 dark:border-slate-700">
                    <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">Buyers ({resourceAnalytics.buyers.length})</h3>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-gray-50 dark:bg-slate-800">
                        <tr>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Buyer</th>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Email</th>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Amount</th>
                          <th className="px-5 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase">Purchased</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                        {resourceAnalytics.buyers.map((buyer, idx) => (
                          <tr key={idx} className="hover:bg-gray-100 dark:hover:bg-slate-800">
                            <td className="px-5 py-3 font-medium text-gray-900 dark:text-gray-100">{buyer.name || '—'}</td>
                            <td className="px-5 py-3 text-gray-600 dark:text-gray-400">{buyer.email || '—'}</td>
                            <td className="px-5 py-3 font-semibold text-blue-600 dark:text-blue-400">₹{buyer.amount}</td>
                            <td className="px-5 py-3 text-gray-600 dark:text-gray-400 text-xs">{buyer.purchasedAt ? new Date(buyer.purchasedAt).toLocaleDateString() : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>}
          </div>
        </div>
      )}

      {/* Add Resource Modal */}
      {showAddModal && (
        <div className="admin-mobile-modal fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 sm:items-center sm:bg-slate-900/45 sm:p-6">
          <div className="admin-modal-card h-full w-full overflow-y-auto rounded-none border-0 border-gray-200 bg-white dark:bg-slate-900 shadow-2xl sm:h-auto sm:max-h-[92vh] sm:max-w-4xl sm:rounded-lg sm:border [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            <div className="sticky top-0 z-30 border-b border-gray-200 bg-gradient-to-r from-[#60A5FA] via-[#3B82F6] to-[#60A5FA] p-5 sm:p-6 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-white">
                    <Plus className="h-3 w-3" />
                    {editingResource ? 'Edit' : 'New'}
                  </span>
                  <h2 className="mt-1.5 text-lg font-bold text-white sm:text-xl">{editingResource ? 'Edit Resource' : 'Add Resources'}</h2>
                  <p className="mt-0.5 text-xs text-white/90 sm:text-sm">{editingResource ? 'Update the details, or save it back as a draft.' : 'Fill the details and publish, or save a draft and finish it later.'}</p>
                </div>
                <button
                  onClick={closeAddModal}
                  className="shrink-0 rounded-full bg-white/10 p-2 text-white transition-colors hover:bg-white/20"
                  aria-label="Close form"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleAddResource} className="bg-gray-50 p-3 dark:bg-slate-800/50 sm:p-4 overflow-x-hidden">
              <div className="grid w-full gap-3">
              <div className="space-y-4">
              <div className="rounded-lg border-none bg-white dark:bg-slate-900 p-5 shadow-sm">
                <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={newResource.title}
                  onChange={(e) => setNewResource({ ...newResource, title: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-[#60A5FA] focus:border-transparent text-gray-900 dark:text-gray-100 bg-white dark:bg-slate-800 transition-all"
                  placeholder="Enter resource title"
                />
              </div>

              <div className="rounded-lg border-none bg-white dark:bg-slate-900 p-5 shadow-sm">
                <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  Description
                </label>
                <RichTextEditor
                  value={newResource.description}
                  onChange={(value) => setNewResource({ ...newResource, description: value })}
                  placeholder="Enter resource description with formatting..."
                  className="w-full"
                  maxLength={10000}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-none bg-white dark:bg-slate-900 px-4 py-3 shadow-sm">
                <label className="text-sm font-semibold text-gray-900 dark:text-gray-100">Resource type</label>
                <div role="tablist" aria-label="Choose whether this resource is free or paid" className="relative grid h-10 w-44 grid-cols-2 rounded-lg bg-gray-100 dark:bg-slate-800 p-1">
                  <span aria-hidden="true" className={`absolute bottom-1 top-1 w-[calc(50%-4px)] rounded-lg bg-white dark:bg-slate-700 shadow-sm transition-transform duration-300 ease-out ${resourceAccess === 'free' ? 'translate-x-1' : 'translate-x-[calc(100%+3px)]'}`} />
                  <button type="button" role="tab" aria-selected={resourceAccess === 'free'} onClick={() => { setResourceAccess('free'); setNewResource({ ...newResource, price: '0', discount: '' }); }} className={`relative z-10 rounded-lg text-sm font-bold transition-colors ${resourceAccess === 'free' ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'}`}>Free</button>
                  <button type="button" role="tab" aria-selected={resourceAccess === 'paid'} onClick={() => { setResourceAccess('paid'); }} className={`relative z-10 rounded-lg text-sm font-bold transition-colors ${resourceAccess === 'paid' ? 'text-blue-600 dark:text-blue-400' : 'text-gray-500 dark:text-gray-400'}`}>Paid</button>
                </div>
              </div>

              {resourceAccess === 'paid' && <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border-none bg-white dark:bg-slate-900 p-5 shadow-sm">
                <div>
                  <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                    Price (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newResource.price}
                    onChange={(e) => setNewResource({ ...newResource, price: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-[#60A5FA] focus:border-transparent text-gray-900 dark:text-gray-100 bg-white dark:bg-slate-800 transition-all"
                    placeholder="0.00"
                  />
                </div>
                <div className="mt-4">
                  <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                    Price (USD $)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newResource.priceUsd}
                    onChange={(e) => setNewResource({ ...newResource, priceUsd: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-200 rounded-lg focus:ring-2 focus:ring-[#60A5FA] focus:border-transparent text-gray-900 dark:text-gray-100 bg-white dark:bg-slate-800 transition-all"
                    placeholder="0.00"
                  />
                  <p className="mt-2 text-xs text-slate-500 dark:text-gray-400">
                    Optional. India sees the ₹ price; every other country sees this $ price (empty falls back to a converted ₹ price). Tax and fees from Settings are added automatically at checkout.
                  </p>
                </div>
                </div>

                <div className="rounded-lg border-none bg-white dark:bg-slate-900 p-5 shadow-sm">
                <div>
                  <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                    Discount Type
                  </label>
                  <div className="flex gap-1 mb-3 relative bg-gray-200 dark:bg-slate-700 rounded-md p-0.5">
                    <div className={`absolute top-0.5 bottom-0.5 w-[calc(50%-2px)] bg-blue-500 rounded-sm transition-all duration-300 ease-in-out ${discountType === 'percentage' ? 'left-0.5' : 'left-[calc(50%+1px)]'}`} />
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountType('percentage');
                        setNewResource({ ...newResource, discount: '' });
                      }}
                      className={`flex-1 py-1.5 px-3 rounded-sm transition-all duration-300 z-10 text-xs font-medium whitespace-nowrap flex items-center justify-center ${discountType === 'percentage' ? 'text-white' : 'text-gray-700 dark:text-gray-300'}`}
                    >
                      Percentage (%)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiscountType('fixed');
                        setNewResource({ ...newResource, discount: '' });
                      }}
                      className={`flex-1 py-1.5 px-3 rounded-sm transition-all duration-300 z-10 text-xs font-medium whitespace-nowrap flex items-center justify-center ${discountType === 'fixed' ? 'text-white' : 'text-gray-700 dark:text-gray-300'}`}
                    >
                      Fixed Price (₹)
                    </button>
                  </div>
                  <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                    {discountType === 'percentage' ? 'Discount Percentage (%)' : 'Discount Amount (₹)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={discountType === 'percentage' ? 100 : undefined}
                    step="0.01"
                    value={newResource.discount}
                    onChange={(e) => setNewResource({ ...newResource, discount: e.target.value })}
                    className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 dark:text-gray-100 bg-white dark:bg-slate-800 transition-all placeholder-gray-500 dark:placeholder-gray-400"
                    placeholder={discountType === 'percentage' ? 'No discount' : 'No discount'}
                  />
                </div>
              </div>
              </div>}

              <div className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
                <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  Link Type
                </label>
                <select
                  value={newResource.linkType}
                  onChange={(e) => setNewResource({ ...newResource, linkType: e.target.value as 'google_drive' | 'notion' | 'docs' })}
                  className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 dark:text-gray-100 transition-all bg-white dark:bg-slate-800"
                >
                  <option value="google_drive">Google Drive</option>
                  <option value="notion">Notion</option>
                  <option value="docs">Google Docs</option>
                </select>
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
                <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  {newResource.linkType === 'google_drive' ? 'Google Drive File Link' : newResource.linkType === 'notion' ? 'Notion Page Link' : 'Google Docs Link'}
                </label>
                <input
                  type="url"
                  value={newResource.linkUrl}
                  onChange={(e) => setNewResource({ ...newResource, linkUrl: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 dark:text-gray-100 transition-all bg-white dark:bg-slate-800"
                  placeholder={newResource.linkType === 'google_drive' ? 'https://drive.google.com/file/d/...' : newResource.linkType === 'notion' ? 'https://notion.so/...' : 'https://docs.google.com/document/d/...'}
                />
                {newResource.isBundle && (
                  <p className="mt-2 text-xs text-slate-500 dark:text-gray-400">Optional for bundles — buyers unlock the selected resources below.</p>
                )}
              </div>

              <div className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
                <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  Category
                </label>
                <select
                  value={newResource.category}
                  onChange={(e) => setNewResource({ ...newResource, category: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 dark:text-gray-100 transition-all bg-white dark:bg-slate-800"
                >
                  <option value="">Select a category</option>
                  {categories.map((cat) => (
                    <option key={cat._id} value={cat.name}>
                      {cat.name}
                    </option>
                  ))}
                </select>
                {categories.length === 0 && (
                  <p className="text-sm text-red-500 mt-1">No categories available. Please add a category first.</p>
                )}
              </div>

              {/* Free sample link (optional) */}
              <div className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
                <label className="block text-sm font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  Free Sample Link (optional)
                </label>
                <input
                  type="url"
                  value={newResource.sampleUrl}
                  onChange={(e) => setNewResource({ ...newResource, sampleUrl: e.target.value })}
                  className="w-full px-4 py-3 border border-gray-300 dark:border-gray-700 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900 dark:text-gray-100 transition-all bg-white dark:bg-slate-800"
                  placeholder="https://drive.google.com/file/d/... (public preview)"
                />
                <p className="mt-2 text-xs text-slate-500 dark:text-gray-400">
                  Shown as a “View Free Sample” button on the resource page before purchase.
                </p>
              </div>

              {/* Bundle / combo pack mode */}
              <div className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-slate-900 p-5 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">Bundle / Combo Pack</h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">One purchase unlocks all selected resources.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={newResource.isBundle}
                    onClick={() => setNewResource({ ...newResource, isBundle: !newResource.isBundle, category: !newResource.isBundle ? 'Bundles' : newResource.category })}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${newResource.isBundle ? 'bg-blue-500' : 'bg-gray-300 dark:bg-slate-700'}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${newResource.isBundle ? 'left-[22px]' : 'left-0.5'}`} />
                  </button>
                </div>

                {newResource.isBundle && (
                  <div className="mt-4">
                    <input
                      type="text"
                      value={bundleSearch}
                      onChange={(e) => setBundleSearch(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-gray-900 dark:text-gray-100 bg-white dark:bg-slate-800 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      placeholder="Search resources to add…"
                    />
                    <div className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1">
                      {resources
                        .filter((r) => r._id !== editingResource?._id)
                        .filter((r) => `${r.title} ${r.category}`.toLowerCase().includes(bundleSearch.trim().toLowerCase()))
                        .map((r) => {
                          const checked = newResource.bundleResourceIds.includes(r._id);
                          const cover = r.images && r.images.length > 0 ? r.images[0] : r.thumbnailUrl;
                          return (
                            <label
                              key={r._id}
                              className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-2 text-sm transition-colors ${
                                checked
                                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30'
                                  : 'border-slate-200 dark:border-gray-700 hover:border-slate-300 dark:hover:border-gray-600'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setNewResource((current) => ({
                                    ...current,
                                    bundleResourceIds: checked
                                      ? current.bundleResourceIds.filter((id) => id !== r._id)
                                      : [...current.bundleResourceIds, r._id],
                                  }))
                                }
                                className="h-4 w-4 accent-blue-500"
                              />
                              {cover ? (
                                <img src={cover} alt="" className="h-8 w-8 shrink-0 rounded object-cover" />
                              ) : (
                                <span className="h-8 w-8 shrink-0 rounded bg-slate-100 dark:bg-slate-800" />
                              )}
                              <span className="min-w-0 flex-1 truncate font-medium text-gray-900 dark:text-gray-100">{r.title}</span>
                              <span className="shrink-0 text-xs text-slate-500 dark:text-gray-400">₹{r.price}</span>
                            </label>
                          );
                        })}
                      {resources.filter((r) => r._id !== editingResource?._id).length === 0 && (
                        <p className="py-2 text-sm text-slate-500 dark:text-gray-400">Create regular resources first, then bundle them together.</p>
                      )}
                    </div>
                    {newResource.bundleResourceIds.length > 0 && (
                      <p className="mt-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
                        {newResource.bundleResourceIds.length} resource{newResource.bundleResourceIds.length > 1 ? 's' : ''} in this bundle
                      </p>
                    )}
                  </div>
                )}
              </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-slate-800 p-4 shadow-sm">
                  <div className="mb-3">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-gray-100">Resource Images (Up to 10)</h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-gray-400">Add up to 10 images to showcase your resource.</p>
                  </div>

                  {/* Image Grid */}
                  {newResource.images.length > 0 && (
                    <div className="mb-4 grid grid-cols-4 gap-2 sm:grid-cols-6">
                      {newResource.images.map((imageUrl, index) => (
                        <div key={index} className="relative group">
                          <img
                            src={imageUrl}
                            alt={`Image ${index + 1}`}
                            className="aspect-square w-full rounded-lg object-cover border border-slate-200 dark:border-gray-700"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              setNewResource({
                                ...newResource,
                                images: newResource.images.filter((_, i) => i !== index),
                              });
                            }}
                            className="absolute top-1 right-1 bg-red-500 hover:bg-red-600 text-white rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Add Image Section */}
                  {newResource.images.length < 10 && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <label className={`cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium transition-all ${newImageInputType === 'url' ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 shadow-sm' : 'border-slate-200 dark:border-gray-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-gray-400 hover:border-slate-300 dark:hover:border-gray-600'}`}>
                          <input
                            type="radio"
                            name="imageType"
                            checked={newImageInputType === 'url'}
                            onChange={() => setNewImageInputType('url')}
                            className="sr-only"
                          />
                          <span>URL</span>
                        </label>
                        <label className={`cursor-pointer rounded-lg border px-3 py-2 text-center text-sm font-medium transition-all ${newImageInputType === 'upload' ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 shadow-sm' : 'border-slate-200 dark:border-gray-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-gray-400 hover:border-slate-300 dark:hover:border-gray-600'}`}>
                          <input
                            type="radio"
                            name="imageType"
                            checked={newImageInputType === 'upload'}
                            onChange={() => setNewImageInputType('upload')}
                            className="sr-only"
                          />
                          <span>Upload</span>
                        </label>
                      </div>

                      {newImageInputType === 'url' ? (
                        <div className="mt-4">
                          <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-gray-300">Image URL</label>
                          <div className="flex gap-2">
                            <input
                              type="url"
                              value={newResource.tempImageUrl || ''}
                              onChange={(e) => setNewResource({ ...newResource, tempImageUrl: e.target.value })}
                              className="flex-1 rounded-lg border border-gray-300 dark:border-gray-700 px-4 py-3 text-gray-900 dark:text-gray-100 bg-white dark:bg-slate-800 transition-all focus:border-transparent focus:ring-2 focus:ring-blue-500"
                              placeholder="https://example.com/image.jpg"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (newResource.tempImageUrl?.trim()) {
                                  setNewResource({
                                    ...newResource,
                                    images: [...newResource.images, newResource.tempImageUrl.trim()],
                                    tempImageUrl: '',
                                  });
                                }
                              }}
                              className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg font-medium transition-colors"
                            >
                              Add
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-4">
                          <label className="mb-2 block text-sm font-medium text-slate-700 dark:text-gray-300">Upload image</label>
                          <div className="rounded-lg border border-dashed border-slate-300 dark:border-gray-600 bg-slate-50 dark:bg-slate-800/50 p-4">
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              onChange={(e) => {
                                const files = Array.from(e.target.files ?? []);
                                if (files.length > 0) {
                                  handleImageUpload(files);
                                }
                                e.target.value = '';
                              }}
                              disabled={newResource.uploadingImage}
                              className="block w-full text-sm text-slate-600 dark:text-gray-400 file:mr-4 file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:py-2.5 file:font-medium file:text-white hover:file:bg-blue-700 disabled:cursor-not-allowed"
                            />
                            <p className="mt-2 text-xs text-slate-500 dark:text-gray-400">You can select up to {Math.max(0, 10 - newResource.images.length)} image(s) at once.</p>
                            {newResource.uploadingImage && uploadProgress && (
                              <div className="mt-3">
                                <div className="flex items-center justify-between text-xs font-medium text-blue-700 dark:text-blue-400">
                                  <span>
                                    Uploading {uploadProgress.done}/{uploadProgress.total} image{uploadProgress.total === 1 ? '' : 's'}...
                                  </span>
                                  <span>{Math.round((uploadProgress.done / uploadProgress.total) * 100)}%</span>
                                </div>
                                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-gray-700" role="progressbar" aria-valuemin={0} aria-valuemax={uploadProgress.total} aria-valuenow={uploadProgress.done}>
                                  <div
                                    className="h-full rounded-full bg-blue-600 transition-all duration-300 dark:bg-blue-500"
                                    style={{ width: `${Math.max(4, (uploadProgress.done / uploadProgress.total) * 100)}%` }}
                                  />
                                </div>
                              </div>
                            )}
                            {newResource.uploadingImage && !uploadProgress && (
                              <p className="mt-3 text-sm font-medium text-blue-600 dark:text-blue-400">Uploading image...</p>
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {newResource.images.length >= 10 && (
                    <p className="mt-4 text-sm text-amber-600 dark:text-amber-400 font-medium">Maximum 10 images reached. Remove an image to add another.</p>
                  )}
                </div>

                <div className="rounded-lg border border-blue-100 dark:border-blue-900/30 bg-gradient-to-br from-blue-50 to-indigo-50 dark:from-slate-800 dark:to-slate-900 p-5 shadow-sm">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-gray-100">Quick Tips</h3>
                  <ul className="mt-3 space-y-2 text-sm text-slate-600 dark:text-gray-400">
                    <li>Use a bright thumbnail so the resource card stands out.</li>
                    <li>Keep title short and description crisp for better readability.</li>
                    <li>Check the delivery link before saving the resource.</li>
                  </ul>
                </div>
              </div>
                </div>

              <div className="sticky bottom-0 z-20 mt-6 border-t border-slate-200 bg-gray-50/95 pt-4 backdrop-blur dark:border-gray-700 dark:bg-slate-800/95">
                {error && (
                  <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 dark:border-red-800 dark:bg-red-900/30 dark:text-red-300" role="alert">
                    {error}
                  </div>
                )}
                <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-xs text-slate-500 dark:text-gray-400">
                    {editingResource ? 'Changes go live after you save.' : 'Drafts stay private until you publish them.'}
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={closeAddModal}
                      className="rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-100 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={addingResource}
                      onClick={() => { submitStatusRef.current = 'draft'; }}
                      className="flex items-center justify-center gap-2 rounded-lg border-2 border-blue-500 bg-white px-5 py-2.5 text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-50 disabled:opacity-50 dark:bg-slate-900 dark:hover:bg-blue-900/20 dark:text-blue-400"
                    >
                      <FileText className="h-4 w-4" />
                      <span>Save as draft</span>
                    </button>
                    <button
                      type="submit"
                      disabled={addingResource}
                      onClick={() => { submitStatusRef.current = 'published'; }}
                      className="flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-lg transition-all hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50"
                    >
                      {addingResource ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>Saving...</span>
                        </>
                      ) : (
                        <span>{editingResource ? 'Save changes' : 'Publish resource'}</span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recycle Bin Modal */}
      {showTrashModal && (
        <div className="fixed inset-0 z-[60] flex items-end bg-gray-900/45 p-0 sm:items-center sm:justify-center sm:p-6">
          <div className="max-h-[88vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-2xl dark:bg-gray-900 sm:max-w-3xl sm:rounded-3xl border border-gray-200 dark:border-gray-700">
            <div className="sticky top-0 z-10 flex items-start justify-between border-b border-gray-200 bg-white px-5 py-5 dark:border-gray-700 dark:bg-gray-900 sm:px-7">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-600 dark:text-blue-400">Recycle Bin</p>
                <h2 className="mt-1 text-xl font-bold text-gray-900 dark:text-gray-100">Recently deleted</h2>
                <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Deleted resources stay here. Restore one to bring it back as a draft.</p>
              </div>
              <button
                onClick={() => setShowTrashModal(false)}
                className="rounded-full p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Close recycle bin"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-5 sm:p-7">
              {/* Auto delete setting */}
              <div className="mb-4 flex flex-col gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 dark:border-gray-700 dark:bg-slate-800/60 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-gray-900 dark:text-gray-100">Auto delete</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">Items in the bin are removed forever after this time.</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={autoDeleteDays}
                    onChange={(e) => saveAutoDeleteDays(Number(e.target.value))}
                    disabled={savingTrashSetting}
                    aria-label="Auto delete deleted resources"
                    className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 disabled:opacity-60 dark:border-gray-600 dark:bg-slate-900 dark:text-gray-200"
                  >
                    <option value={0}>Never</option>
                    <option value={7}>After 7 days</option>
                    <option value={30}>After 30 days</option>
                    <option value={90}>After 90 days</option>
                  </select>
                  {savingTrashSetting && <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />}
                </div>
              </div>

              {trashLoading ? (
                <div className="grid min-h-40 place-items-center">
                  <Loader2 className="h-7 w-7 animate-spin text-blue-600 dark:text-blue-400" />
                </div>
              ) : trashItems.length === 0 ? (
                <div className="rounded-lg border border-dashed border-gray-300 p-10 text-center dark:border-gray-700">
                  <Trash2 className="mx-auto mb-3 h-10 w-10 text-gray-400" />
                  <p className="text-sm font-medium text-gray-700 dark:text-gray-300">Recycle bin is empty</p>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">Deleted resources will show up here.</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {trashItems.map((item) => (
                    <li key={item._id} className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-slate-800">
                      <img
                        src={item.images?.[0] || item.thumbnailUrl || '/placeholder.png'}
                        alt=""
                        className="h-11 w-11 shrink-0 rounded-lg object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-gray-900 dark:text-gray-100">{item.title}</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          Deleted {item.deletedAt ? new Date(item.deletedAt).toLocaleString() : 'recently'}
                        </p>
                      </div>
                      <button
                        onClick={() => restoreResource(item._id)}
                        disabled={restoringId === item._id}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-blue-500 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-600 disabled:opacity-50"
                      >
                        {restoringId === item._id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <RotateCcw className="h-4 w-4" />
                        )}
                        Restore
                      </button>
                      <button
                        onClick={() => deleteForever(item._id, item.title)}
                        disabled={deletingForeverId === item._id}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 dark:border-red-900/40 dark:text-red-400 dark:hover:bg-red-900/20"
                        aria-label={`Delete ${item.title} forever`}
                      >
                        {deletingForeverId === item._id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Trash2 className="h-4 w-4" />
                        )}
                        Delete
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {trashItems.length > 0 && (
                <div className="mt-4 flex justify-end">
                  <button
                    onClick={emptyTrash}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                    Empty bin
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmationModal
        isOpen={deleteConfirmModal}
        onClose={() => {
          setDeleteConfirmModal(false);
          setItemToDelete(null);
        }}
        onConfirm={confirmDelete}
        title="Move to Recycle Bin"
        message="This resource will move to the recycle bin. You can restore it later. Continue?"
        confirmText="Move to bin"
        cancelText="Cancel"
        variant="danger"
      />
    </AdminLayout>
  );
}

export default function ResourcesPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-white dark:bg-[#0a0a0a]" />}>
      <ResourcesPageContent />
    </Suspense>
  );
}
