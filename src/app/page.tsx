'use client';

import React, { useCallback, useEffect, useState } from 'react';

interface CommentItem {
  _id: string;
  content: string;
  image?: string;
  userName?: string;
  userAvatar?: string;
  createdAt?: string;
}

interface PostItem {
  _id: string;
  content: string;
  image?: string;
  userName?: string;
  userAvatar?: string;
  createdAt?: string;
  likesCount?: number;
  isLiked?: boolean;
  comments?: CommentItem[];
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function getStringField(obj: JsonRecord, keys: string[]): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
    if (isRecord(val)) {
      if (typeof val.secure_url === 'string' && val.secure_url.trim()) {
        return val.secure_url.trim();
      }
      if (typeof val.url === 'string' && val.url.trim()) {
        return val.url.trim();
      }
    }
  }
  return '';
}

function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const token =
    typeof window !== 'undefined'
      ? localStorage.getItem('token') || sessionStorage.getItem('token') || ''
      : '';

  return {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra ?? {}),
  };
}

function extractErrorMessage(raw: unknown, fallback: string): string {
  if (!isRecord(raw)) return fallback;
  if (typeof raw.message === 'string' && raw.message.trim()) return raw.message.trim();
  if (typeof raw.error === 'string' && raw.error.trim()) return raw.error.trim();
  if (isRecord(raw.data) && typeof raw.data.message === 'string' && raw.data.message.trim()) {
    return raw.data.message.trim();
  }
  return fallback;
}

function extractUserInfo(raw: unknown): { name: string; avatar: string } {
  if (!isRecord(raw)) return { name: '', avatar: '' };

  const dataObj = isRecord(raw.data) ? raw.data : null;
  const u: JsonRecord = isRecord(raw.user)
    ? raw.user
    : dataObj && isRecord(dataObj.user)
      ? dataObj.user
      : dataObj ?? raw;

  const firstName = getStringField(u, ['firstName']);
  const lastName = getStringField(u, ['lastName']);
  const combinedFullName = `${firstName} ${lastName}`.trim();

  const name =
    combinedFullName || getStringField(u, ['username', 'name', 'fullName']);
  const avatar = getStringField(u, [
    'profilePicture',
    'avatar',
    'image',
    'picture',
    'photo',
  ]);

  return { name, avatar };
}

function extractPostImage(item: JsonRecord): string {
  const direct = getStringField(item, ['image', 'picture', 'photo']);
  if (direct) return direct;

  if (Array.isArray(item.attachments) && item.attachments.length > 0) {
    const first: unknown = item.attachments[0];
    if (typeof first === 'string' && first.trim()) return first.trim();
    if (isRecord(first)) {
      if (typeof first.secure_url === 'string' && first.secure_url.trim()) {
        return first.secure_url.trim();
      }
      if (typeof first.url === 'string' && first.url.trim()) {
        return first.url.trim();
      }
    }
  }

  return '';
}

function extractPostsList(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!isRecord(raw)) return [];

  if (Array.isArray(raw.posts)) return raw.posts;
  if (isRecord(raw.data) && Array.isArray(raw.data.posts)) return raw.data.posts;
  if (Array.isArray(raw.data)) return raw.data;

  return [];
}

function normalizeComment(rawComment: unknown, index: number): CommentItem {
  const c: JsonRecord = isRecord(rawComment) ? rawComment : {};
  const authorSource: unknown = c.createdBy ?? c.user ?? c.author ?? c;
  const cInfo = extractUserInfo(authorSource);

  const rawId = c._id ?? c.id;
  const id =
    typeof rawId === 'string' || typeof rawId === 'number'
      ? String(rawId)
      : `comment-${index}`;

  return {
    _id: id,
    content: typeof c.content === 'string' ? c.content : '',
    image: extractPostImage(c) || undefined,
    userName:
      (typeof c.userName === 'string' && c.userName.trim() ? c.userName.trim() : '') ||
      cInfo.name ||
      undefined,
    userAvatar:
      (typeof c.userAvatar === 'string' && c.userAvatar.trim() ? c.userAvatar.trim() : '') ||
      cInfo.avatar ||
      undefined,
    createdAt: typeof c.createdAt === 'string' ? c.createdAt : '',
  };
}

function normalizePost(rawItem: unknown, index: number): PostItem {
  const wrapper: JsonRecord = isRecord(rawItem) ? rawItem : {};
  const item: JsonRecord = isRecord(wrapper.post)
    ? wrapper.post
    : isRecord(wrapper.data)
      ? wrapper.data
      : wrapper;

  const authorSource: unknown = item.createdBy ?? item.user ?? item.author ?? item;
  const { name, avatar } = extractUserInfo(authorSource);

  const likesArray = Array.isArray(item.likes) ? item.likes : null;
  const likesCount =
    typeof item.likesCount === 'number'
      ? item.likesCount
      : likesArray
        ? likesArray.length
        : 0;

  const rawComments = Array.isArray(item.comments) ? item.comments : [];
  const comments: CommentItem[] = rawComments.map((commentItem, cIndex) =>
    normalizeComment(commentItem, cIndex)
  );

  const rawId = item._id ?? item.id;
  const id =
    typeof rawId === 'string' || typeof rawId === 'number'
      ? String(rawId)
      : `post-${index}`;

  return {
    _id: id,
    content: typeof item.content === 'string' ? item.content : '',
    image: extractPostImage(item) || undefined,
    userName:
      (typeof item.userName === 'string' && item.userName.trim()
        ? item.userName.trim()
        : '') ||
      name ||
      undefined,
    userAvatar:
      (typeof item.userAvatar === 'string' && item.userAvatar.trim()
        ? item.userAvatar.trim()
        : '') ||
      avatar ||
      undefined,
    createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
    likesCount,
    isLiked: Boolean(item.isLiked),
    comments,
  };
}

export default function HomePage() {
  const baseUrl = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');
  const apiBase = `${baseUrl}/api/v1`;

  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>('');

  const [userName, setUserName] = useState<string>('');
  const [userAvatar, setUserAvatar] = useState<string>('');

  const [newPostText, setNewPostText] = useState<string>('');
  const [newPostImage, setNewPostImage] = useState<File | null>(null);
  const [newPostPreview, setNewPostPreview] = useState<string>('');

  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editingPostText, setEditingPostText] = useState<string>('');

  const [commentInputs, setCommentInputs] = useState<Record<string, string>>({});
  const [commentImages, setCommentImages] = useState<Record<string, File | null>>({});
  const [commentPreviews, setCommentPreviews] = useState<Record<string, string>>({});
  const [replyParentIds, setReplyParentIds] = useState<Record<string, string>>({});

  const [editingComment, setEditingComment] = useState<{
    postId: string;
    commentId: string;
    content: string;
  } | null>(null);

  const readPostsFromApi = useCallback(async () => {
    if (!baseUrl) {
      setFeedback('NEXT_PUBLIC_API_URL is not configured.');
      return;
    }

    const postsRes = await fetch(`${apiBase}/post/`, {
      cache: 'no-store',
      headers: getAuthHeaders(),
    }).catch(() => null);

    if (!postsRes || !postsRes.ok) {
      setFeedback(`Failed to load posts (${postsRes?.status ?? 'Network Error'})`);
      return;
    }

    const raw: unknown = await postsRes.json().catch(() => null);
    const list = extractPostsList(raw);
    setPosts(list.map((item, idx) => normalizePost(item, idx)));
  }, [apiBase, baseUrl]);

  useEffect(() => {
    let active = true;

    async function loadInitialData() {
      if (!baseUrl) {
        if (active) {
          setFeedback('NEXT_PUBLIC_API_URL is not configured.');
          setLoading(false);
        }
        return;
      }

      const [profileRes, postsRes] = await Promise.all([
        fetch(`${apiBase}/user/get-profile`, {
          cache: 'no-store',
          headers: getAuthHeaders(),
        }).catch(() => null),
        fetch(`${apiBase}/post/`, {
          cache: 'no-store',
          headers: getAuthHeaders(),
        }).catch(() => null),
      ]);

      if (!active) return;

      if (profileRes && profileRes.ok) {
        const profileRaw: unknown = await profileRes.json().catch(() => null);
        const info = extractUserInfo(profileRaw);
        if (info.name) setUserName(info.name);
        if (info.avatar) setUserAvatar(info.avatar);
      }

      if (postsRes && postsRes.ok) {
        const raw: unknown = await postsRes.json().catch(() => null);
        const list = extractPostsList(raw);
        setPosts(list.map((item, idx) => normalizePost(item, idx)));
      } else {
        setFeedback(`Failed to load posts (${postsRes?.status ?? 'Network Error'})`);
      }

      setLoading(false);
    }

    void loadInitialData();

    return () => {
      active = false;
    };
  }, [apiBase, baseUrl]);

  const handlePostImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setNewPostImage(null);
      setNewPostPreview('');
      return;
    }

    setNewPostImage(file);
    setNewPostPreview(URL.createObjectURL(file));
  };

  const handleClearPostImage = () => {
    setNewPostImage(null);
    setNewPostPreview('');
  };

  const handleCommentImageChange = (postId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setCommentImages((prev) => ({ ...prev, [postId]: null }));
      setCommentPreviews((prev) => ({ ...prev, [postId]: '' }));
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setCommentImages((prev) => ({ ...prev, [postId]: file }));
    setCommentPreviews((prev) => ({ ...prev, [postId]: previewUrl }));
  };

  const handleClearCommentImage = (postId: string) => {
    setCommentImages((prev) => ({ ...prev, [postId]: null }));
    setCommentPreviews((prev) => ({ ...prev, [postId]: '' }));
  };

  const handleCreatePost = async () => {
    if (!newPostText.trim() && !newPostImage) {
      setFeedback('Write post content or choose an image first.');
      return;
    }

    setSubmitting(true);
    setFeedback('');

    let res: Response | null;

    if (newPostImage) {
      const formData = new FormData();
      formData.append('content', newPostText.trim());
      formData.append('attachments', newPostImage);

      res = await fetch(`${apiBase}/post/`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: formData,
      }).catch(() => null);
    } else {
      res = await fetch(`${apiBase}/post/`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ content: newPostText.trim() }),
      }).catch(() => null);
    }

    setSubmitting(false);

    if (!res || !res.ok) {
      const errBody: unknown = res ? await res.json().catch(() => null) : null;
      setFeedback(
        extractErrorMessage(
          errBody,
          `Create post failed (${res?.status ?? 'Network Error'})`
        )
      );
      return;
    }

    setNewPostText('');
    setNewPostImage(null);
    setNewPostPreview('');
    setFeedback('Post created.');
    await readPostsFromApi();
  };

  const handleToggleLike = async (postId: string) => {
    setFeedback('');
    const res = await fetch(`${apiBase}/post/${postId}/like`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    }).catch(() => null);

    if (!res || !res.ok) {
      setFeedback(`Like failed (${res?.status ?? 'Network Error'})`);
      return;
    }

    await readPostsFromApi();
  };

  const handleSavePostEdit = async (postId: string) => {
    if (!editingPostText.trim()) return;

    setFeedback('');
    const res = await fetch(`${apiBase}/post/${postId}/update`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ content: editingPostText.trim() }),
    }).catch(() => null);

    if (!res || !res.ok) {
      const errBody: unknown = res ? await res.json().catch(() => null) : null;
      setFeedback(
        extractErrorMessage(errBody, `Update post failed (${res?.status ?? 'Network Error'})`)
      );
      return;
    }

    setEditingPostId(null);
    setEditingPostText('');
    setFeedback('Post updated.');
    await readPostsFromApi();
  };

  const handleDeletePost = async (postId: string) => {
    setFeedback('');
    const res = await fetch(`${apiBase}/post/${postId}/delete`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }).catch(() => null);

    if (!res || !res.ok) {
      setFeedback(`Delete post failed (${res?.status ?? 'Network Error'})`);
      return;
    }

    setFeedback('Post deleted.');
    await readPostsFromApi();
  };

  const handleAddComment = async (postId: string) => {
    const text = (commentInputs[postId] ?? '').trim();
    const imgFile = commentImages[postId] ?? null;
    const parentId = (replyParentIds[postId] ?? '').trim();

    if (!text && !imgFile) return;

    setFeedback('');
    let res: Response | null;

    if (imgFile) {
      const formData = new FormData();
      formData.append('content', text);
      formData.append('attachments', imgFile);
      if (parentId) {
        formData.append('parentId', parentId);
      }

      res = await fetch(`${apiBase}/post/${postId}/comment`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: formData,
      }).catch(() => null);
    } else {
      const payload: { content: string; parentId?: string } = { content: text };
      if (parentId) {
        payload.parentId = parentId;
      }

      res = await fetch(`${apiBase}/post/${postId}/comment`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      }).catch(() => null);
    }

    if (!res || !res.ok) {
      const errBody: unknown = res ? await res.json().catch(() => null) : null;
      setFeedback(
        extractErrorMessage(errBody, `Add comment failed (${res?.status ?? 'Network Error'})`)
      );
      return;
    }

    setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
    setCommentImages((prev) => ({ ...prev, [postId]: null }));
    setCommentPreviews((prev) => ({ ...prev, [postId]: '' }));
    setReplyParentIds((prev) => ({ ...prev, [postId]: '' }));
    await readPostsFromApi();
  };

  const handleSaveCommentEdit = async () => {
    if (!editingComment || !editingComment.content.trim()) return;

    setFeedback('');
    const { commentId, content } = editingComment;

    const res = await fetch(`${apiBase}/post/comment/${commentId}`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ content: content.trim() }),
    }).catch(() => null);

    if (!res || !res.ok) {
      setFeedback(`Update comment failed (${res?.status ?? 'Network Error'})`);
      return;
    }

    setEditingComment(null);
    await readPostsFromApi();
  };

  const handleDeleteComment = async (commentId: string) => {
    setFeedback('');
    const res = await fetch(`${apiBase}/post/comment/${commentId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }).catch(() => null);

    if (!res || !res.ok) {
      setFeedback(`Delete comment failed (${res?.status ?? 'Network Error'})`);
      return;
    }

    await readPostsFromApi();
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-3 py-4 sm:px-6 sm:py-6 space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg sm:text-2xl font-bold text-gray-900">Posts</h1>
        <span className="text-xs sm:text-sm text-gray-500">{posts.length} posts</span>
      </div>

      {feedback && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs sm:text-sm text-blue-900">
          {feedback}
        </div>
      )}

      {(userName || userAvatar) && (
        <div className="rounded-lg border border-gray-200 bg-white p-3 sm:p-4 shadow-sm flex items-center gap-3">
          {userAvatar && (
            <img
              src={userAvatar}
              alt={userName || 'User'}
              className="h-10 w-10 rounded-full object-cover border border-gray-200 shrink-0"
            />
          )}
          {userName && (
            <p className="truncate text-sm font-semibold text-gray-800">{userName}</p>
          )}
        </div>
      )}

      <div className="rounded-lg border border-gray-200 bg-white p-3 sm:p-4 shadow-sm space-y-3">
        <textarea
          value={newPostText}
          onChange={(e) => setNewPostText(e.target.value)}
          placeholder="What's on your mind?"
          rows={2}
          className="w-full rounded border border-gray-300 p-2 sm:p-2.5 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />

        {newPostPreview && (
          <div className="relative inline-block">
            <img
              src={newPostPreview}
              alt="Post preview"
              className="max-h-60 w-auto rounded-lg border border-gray-200 object-cover"
            />
            <button
              type="button"
              onClick={handleClearPostImage}
              className="mt-1.5 inline-block rounded bg-red-50 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-100"
            >
              Remove Image
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <label className="cursor-pointer rounded border border-gray-300 px-3 py-1.5 text-xs sm:text-sm text-gray-700 hover:bg-gray-50 w-full sm:w-auto text-center">
            Upload Post Image
            <input
              type="file"
              accept="image/*"
              onChange={handlePostImageChange}
              className="hidden"
            />
          </label>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleCreatePost()}
            className="w-full sm:w-auto rounded bg-blue-600 px-4 py-2 sm:py-1.5 text-xs sm:text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {submitting ? 'Creating...' : 'Create Post'}
          </button>
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-gray-500">Loading posts...</p>
      ) : posts.length === 0 ? (
        <p className="text-sm text-gray-500">No posts found.</p>
      ) : (
        <div className="space-y-3 sm:space-y-4">
          {posts.map((post) => {
            const postComments = Array.isArray(post.comments) ? post.comments : [];
            const isEditingThisPost = editingPostId === post._id;
            const activeReplyId = replyParentIds[post._id] ?? '';

            return (
              <article
                key={post._id}
                className="rounded-lg border border-gray-200 bg-white p-3 sm:p-4 shadow-sm space-y-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {post.userAvatar && (
                      <img
                        src={post.userAvatar}
                        alt={post.userName || 'User'}
                        className="h-9 w-9 rounded-full object-cover border border-gray-200 shrink-0"
                      />
                    )}

                    <div className="min-w-0">
                      {post.userName && (
                        <p className="truncate text-sm font-semibold text-gray-800">
                          {post.userName}
                        </p>
                      )}
                      {post.createdAt && (
                        <p className="text-xs text-gray-400">{post.createdAt}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3 self-end sm:self-auto text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPostId(post._id);
                        setEditingPostText(post.content || '');
                      }}
                      className="text-blue-600 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePost(post._id)}
                      className="text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {isEditingThisPost ? (
                  <div className="space-y-2">
                    <textarea
                      value={editingPostText}
                      onChange={(e) => setEditingPostText(e.target.value)}
                      rows={2}
                      className="w-full rounded border border-gray-300 p-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSavePostEdit(post._id)}
                        className="rounded bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPostId(null);
                          setEditingPostText('');
                        }}
                        className="rounded bg-gray-200 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  post.content && <p className="break-words text-sm text-gray-700">{post.content}</p>
                )}

                {post.image && (
                  <div className="overflow-hidden rounded-lg border border-gray-100">
                    <img
                      src={post.image}
                      alt="Post attachment"
                      className="max-h-96 w-full object-cover"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-4 border-t pt-2 text-xs text-gray-600">
                  <button
                    type="button"
                    onClick={() => void handleToggleLike(post._id)}
                    className={`font-medium ${post.isLiked ? 'text-blue-600' : 'text-gray-600'}`}
                  >
                    {post.isLiked ? 'Liked' : 'Like'} ({post.likesCount ?? 0})
                  </button>
                  <span>Comments ({postComments.length})</span>
                </div>

                <div className="space-y-2 border-t pt-2">
                  {postComments.map((comment) => {
                    const isEditingThisComment =
                      editingComment?.postId === post._id &&
                      editingComment?.commentId === comment._id;

                    return (
                      <div
                        key={comment._id}
                        className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between rounded bg-gray-50 px-3 py-2 text-xs"
                      >
                        {isEditingThisComment ? (
                          <div className="flex w-full flex-col sm:flex-row sm:items-center gap-2">
                            <input
                              type="text"
                              value={editingComment.content}
                              onChange={(e) =>
                                setEditingComment((prev) =>
                                  prev ? { ...prev, content: e.target.value } : null
                                )
                              }
                              className="w-full flex-1 rounded border border-gray-300 px-2 py-1.5 text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                            <div className="flex gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleSaveCommentEdit()}
                                className="rounded bg-blue-600 px-2.5 py-1 text-white hover:bg-blue-700"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingComment(null)}
                                className="rounded bg-gray-200 px-2.5 py-1 text-gray-700 hover:bg-gray-300"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-start gap-2 min-w-0">
                              {comment.userAvatar && (
                                <img
                                  src={comment.userAvatar}
                                  alt={comment.userName || 'User'}
                                  className="h-6 w-6 rounded-full object-cover border border-gray-200 shrink-0 mt-0.5"
                                />
                              )}

                              <div className="min-w-0 space-y-1.5">
                                <div className="break-words">
                                  {comment.userName && (
                                    <span className="font-semibold text-gray-800">
                                      {comment.userName}:{' '}
                                    </span>
                                  )}
                                  {comment.content && (
                                    <span className="text-gray-700">{comment.content}</span>
                                  )}
                                </div>

                                {comment.image && (
                                  <img
                                    src={comment.image}
                                    alt="Comment attachment"
                                    className="max-h-40 w-auto rounded border border-gray-200 object-cover"
                                  />
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setReplyParentIds((prev) => ({
                                    ...prev,
                                    [post._id]: comment._id,
                                  }))
                                }
                                className="text-gray-600 hover:underline"
                              >
                                Reply
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingComment({
                                    postId: post._id,
                                    commentId: comment._id,
                                    content: comment.content || '',
                                  })
                                }
                                className="text-blue-600 hover:underline"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteComment(comment._id)}
                                className="text-red-600 hover:underline"
                              >
                                Delete
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}

                  {activeReplyId && (
                    <div className="flex items-center justify-between rounded bg-blue-50 px-2.5 py-1 text-[11px] text-blue-800">
                      <span>Replying to comment ID: {activeReplyId}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setReplyParentIds((prev) => ({ ...prev, [post._id]: '' }))
                        }
                        className="font-semibold hover:underline"
                      >
                        Cancel Reply
                      </button>
                    </div>
                  )}

                  {commentPreviews[post._id] && (
                    <div className="flex items-center gap-2 pt-1">
                      <img
                        src={commentPreviews[post._id]}
                        alt="Comment preview"
                        className="h-14 w-auto rounded border border-gray-200 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => handleClearCommentImage(post._id)}
                        className="rounded bg-red-50 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-100"
                      >
                        Remove Image
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={commentInputs[post._id] ?? ''}
                      onChange={(e) =>
                        setCommentInputs((prev) => ({ ...prev, [post._id]: e.target.value }))
                      }
                      placeholder={activeReplyId ? 'Write a reply...' : 'Write a comment...'}
                      className="w-full flex-1 rounded border border-gray-300 px-3 py-1.5 text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />

                    <label className="cursor-pointer rounded border border-gray-300 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50 w-full sm:w-auto text-center shrink-0">
                      Image
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleCommentImageChange(post._id, e)}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => void handleAddComment(post._id)}
                      className="w-full sm:w-auto rounded bg-blue-600 px-3 py-1.5 text-xs text-white hover:bg-blue-700 shrink-0"
                    >
                      {activeReplyId ? 'Reply' : 'Comment'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}