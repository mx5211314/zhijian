const { getPosts } = require('../../utils/mock-data');
const { openPublish } = require('../../utils/publish-navigation');

Page({
    data: {
        posts: [],
        loading: true,
    },

    onLoad() {
        this.loadPosts();
    },

    onPullDownRefresh() {
        this.loadPosts(() => wx.stopPullDownRefresh());
    },

    loadPosts(done) {
        setTimeout(() => {
            this.setData({ posts: getPosts(), loading: false });
            if (done) done();
        }, 300);
    },

    toggleLike(event) {
        const id = event.currentTarget.dataset.id;
        const posts = this.data.posts.map((post) => {
            if (post.id !== id) return post;
            return {
                ...post,
                liked: !post.liked,
                likes: post.liked ? post.likes - 1 : post.likes + 1,
            };
        });
        this.setData({ posts });
    },

    openCircle(event) {
        const id = event.currentTarget.dataset.circleid;
        wx.navigateTo({ url: '/pages/circle-detail/circle-detail?id=' + id });
    },

    goPublish() {
        openPublish();
    },
});
