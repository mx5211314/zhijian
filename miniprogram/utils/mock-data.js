const circles = [
    {
        id: 'c1',
        name: '周末徒步',
        cover: '#7C9A8E',
        members: 6,
        description: '每周一次，走进山里',
        unread: 2,
    },
    {
        id: 'c2',
        name: '大学室友',
        cover: '#C08A6E',
        members: 4,
        description: '毕业十年，还在一起吃饭',
        unread: 0,
    },
    {
        id: 'c3',
        name: '孩子的成长',
        cover: '#8EA9C0',
        members: 5,
        description: '记录那些一晃而过的瞬间',
        unread: 1,
    },
    {
        id: 'c4',
        name: '读书会',
        cover: '#A996B8',
        members: 8,
        description: '每月一本，慢慢读',
        unread: 0,
    },
];

const posts = [
    {
        id: 'p1',
        circleId: 'c1',
        circleName: '周末徒步',
        author: '小林',
        avatarText: '林',
        avatarColor: '#7C9A8E',
        title: '山顶的风，值得这一路',
        body: '从北坡上去，用了三个小时。云在脚下的那一刻，所有疲惫都值了。下次带大家一起走这条线。',
        occurredAt: '2026-11-28',
        location: '西山',
        imageCount: 3,
        likes: 8,
        comments: 3,
        liked: false,
    },
    {
        id: 'p2',
        circleId: 'c2',
        circleName: '大学室友',
        author: '阿宇',
        avatarText: '宇',
        avatarColor: '#C08A6E',
        title: '十年了，还是那家小馆',
        body: '毕业十年聚会，老地方，老味道。包间里笑声还是和当年一样大。',
        occurredAt: '2026-11-22',
        location: '学校东门',
        imageCount: 2,
        likes: 12,
        comments: 5,
        liked: true,
    },
    {
        id: 'p3',
        circleId: 'c3',
        circleName: '孩子的成长',
        author: '小夏',
        avatarText: '夏',
        avatarColor: '#8EA9C0',
        title: '第一次自己系鞋带',
        body: '蹲在门口研究了五分钟，终于成功了。举着小脸跑过来给我看，眼睛亮亮的。',
        occurredAt: '2026-11-18',
        location: '家里',
        imageCount: 1,
        likes: 15,
        comments: 4,
        liked: false,
    },
    {
        id: 'p4',
        circleId: 'c4',
        circleName: '读书会',
        author: '橙子',
        avatarText: '橙',
        avatarColor: '#A996B8',
        title: '十一月共读小结',
        body: '这次读完了《置身事内》，大家的讨论比书还精彩。下个月想读点轻松的，欢迎推荐。',
        occurredAt: '2026-11-15',
        location: '',
        imageCount: 0,
        likes: 6,
        comments: 7,
        liked: false,
    },
];

const circleDetail = {
    c1: {
        name: '周末徒步',
        members: 6,
        description: '每周一次，走进山里',
        announcement: '本周六上午八点集合，记得带水和手套。',
        activities: [
            { id: 'a1', title: '西山徒步', date: '2026-12-05', going: 4, pending: 1 },
            { id: 'a2', title: '年末登山', date: '2026-12-27', going: 2, pending: 3 },
        ],
    },
    c2: {
        name: '大学室友',
        members: 4,
        description: '毕业十年，还在一起吃饭',
        announcement: '年底聚会筹备中，时间与地点待定。',
        activities: [],
    },
    c3: {
        name: '孩子的成长',
        members: 5,
        description: '记录那些一晃而过的瞬间',
        announcement: '',
        activities: [],
    },
    c4: {
        name: '读书会',
        members: 8,
        description: '每月一本，慢慢读',
        announcement: '十二月共读《事实》，请提前准备。',
        activities: [{ id: 'a3', title: '十二月共读分享', date: '2026-12-20', going: 5, pending: 2 }],
    },
};

function getCircles() {
    return circles;
}

function getPosts() {
    return posts;
}

function getCircleDetail(id) {
    return Object.prototype.hasOwnProperty.call(circleDetail, id) ? circleDetail[id] : null;
}

module.exports = {
    getCircles,
    getPosts,
    getCircleDetail,
};
