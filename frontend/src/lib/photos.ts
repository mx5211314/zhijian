import type { Media, PostDetail, StoryPhoto, User } from '../types'

export function photoStoryTitle(title: string): string {
  return title || '没起名字的小事'
}

export function storyPhotos(detail: PostDetail): StoryPhoto[] {
  const { post, contributions } = detail
  // 图片在发布时只允许绑定上传者自己的记录或补充，作者即照片上传者。
  function from(images: Media[], author: User, contributionId?: number): StoryPhoto[] {
    return images.map((image) => ({
      ...image,
      postId: post.id,
      postTitle: post.title,
      contributionId,
      uploader: { id: author.id, displayName: author.displayName },
    }))
  }
  return [
    ...from(post.images, post.author),
    ...contributions.flatMap((entry) => from(entry.images, entry.author, entry.id)),
  ]
}
