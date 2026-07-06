/**
 * Royal Chess - Complete Engine & UI
 * No external dependencies.
 */

const PIECES = {
    w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
    b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
};

class ChessEngine {
    constructor() {
        this.reset();
    }

    reset() {
        // 0x88 board representation (0-119). Valid squares are where (sq & 0x88) === 0.
        this.board = new Array(128).fill(null);
        this.turn = 'w';
        this.castling = { w: { k: true, q: true }, b: { k: true, q: true } };
        this.epSquare = null;
        this.halfMoves = 0;
        this.moveNumber = 1;
        this.history = [];
        this.positionHistory = {}; // For 3-fold repetition
        this.kings = { w: 0, b: 0 };
        this.loadFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    }

    loadFen(fen) {
        let [pos, turn, castling, ep, half, full] = fen.split(' ');
        let sq = 0;
        for (let char of pos) {
            if (char === '/') sq += 8;
            else if (/\d/.test(char)) sq += parseInt(char);
            else {
                let color = char === char.toUpperCase() ? 'w' : 'b';
                let type = char.toLowerCase();
                this.board[sq] = { type, color };
                if (type === 'k') this.kings[color] = sq;
                sq++;
            }
        }
        this.turn = turn;
        this.castling.w.k = castling.includes('K');
        this.castling.w.q = castling.includes('Q');
        this.castling.b.k = castling.includes('k');
        this.castling.b.q = castling.includes('q');
        this.epSquare = ep === '-' ? null : this.algebraicToSq(ep);
        this.halfMoves = parseInt(half) || 0;
        this.moveNumber = parseInt(full) || 1;
        this.recordPosition();
    }

    generateFen() {
        let fen = '';
        for (let r = 0; r < 8; r++) {
            let empty = 0;
            for (let c = 0; c < 8; c++) {
                let sq = r * 16 + c;
                let p = this.board[sq];
                if (p) {
                    if (empty > 0) fen += empty, empty = 0;
                    fen += p.color === 'w' ? p.type.toUpperCase() : p.type;
                } else empty++;
            }
            if (empty > 0) fen += empty;
            if (r < 7) fen += '/';
        }
        let castling = (this.castling.w.k ? 'K' : '') + (this.castling.w.q ? 'Q' : '') +
                       (this.castling.b.k ? 'k' : '') + (this.castling.b.q ? 'q' : '');
        fen += ` ${this.turn} ${castling || '-'} ${this.epSquare ? this.sqToAlgebraic(this.epSquare) : '-'} ${this.halfMoves} ${this.moveNumber}`;
        return fen;
    }

    algebraicToSq(alg) {
        return (8 - parseInt(alg[1])) * 16 + (alg.charCodeAt(0) - 97);
    }
    sqToAlgebraic(sq) {
        return String.fromCharCode(97 + (sq & 7)) + (8 - (sq >> 4));
    }

    generateMoves(color = this.turn, onlyCaptures = false) {
        let moves = [];
        let pDirs = { w: [-16], b: [16] };
        let pAttacks = { w: [-17, -15], b: [15, 17] };
        let dirs = { n: [-33,-31,-18,-14,14,18,31,33], b: [-17,-15,15,17], r: [-16,-1,1,16], q: [-17,-16,-15,-1,1,15,16,17], k: [-17,-16,-15,-1,1,15,16,17] };

        for (let i = 0; i < 128; i++) {
            if ((i & 0x88) !== 0) continue;
            let p = this.board[i];
            if (!p || p.color !== color) continue;

            if (p.type === 'p') {
                // Pawn moves
                let forward = i + pDirs[color][0];
                if (!onlyCaptures && (forward & 0x88) === 0 && !this.board[forward]) {
                    this.addPawnMoves(moves, i, forward, p, null);
                    let startRank = color === 'w' ? 6 : 1;
                    if ((i >> 4) === startRank) {
                        let f2 = forward + pDirs[color][0];
                        if (!this.board[f2]) moves.push({ from: i, to: f2, p: p, flag: 'b' }); // big pawn push
                    }
                }
                for (let d of pAttacks[color]) {
                    let to = i + d;
                    if ((to & 0x88) !== 0) continue;
                    let target = this.board[to];
                    if (target && target.color !== color) {
                        this.addPawnMoves(moves, i, to, p, target);
                    } else if (to === this.epSquare) {
                        moves.push({ from: i, to, p: p, capture: this.board[to - pDirs[color][0]], flag: 'e' }); // en passant
                    }
                }
            } else {
                // Pieces
                for (let d of dirs[p.type]) {
                    let to = i;
                    while (true) {
                        to += d;
                        if ((to & 0x88) !== 0) break;
                        let target = this.board[to];
                        if (!target) {
                            if (!onlyCaptures) moves.push({ from: i, to, p: p });
                        } else {
                            if (target.color !== color) moves.push({ from: i, to, p: p, capture: target });
                            break;
                        }
                        if (p.type === 'n' || p.type === 'k') break;
                    }
                }
            }
        }
        
        // Castling
        if (!onlyCaptures && color === this.turn && !this.isAttacked(this.kings[color], color === 'w' ? 'b' : 'w')) {
            let rank = color === 'w' ? 112 : 0;
            if (this.castling[color].k && !this.board[rank + 5] && !this.board[rank + 6] && 
                !this.isAttacked(rank + 5, color === 'w' ? 'b' : 'w')) {
                moves.push({ from: rank + 4, to: rank + 6, p: { type: 'k', color }, flag: 'k' });
            }
            if (this.castling[color].q && !this.board[rank + 1] && !this.board[rank + 2] && !this.board[rank + 3] && 
                !this.isAttacked(rank + 3, color === 'w' ? 'b' : 'w')) {
                moves.push({ from: rank + 4, to: rank + 2, p: { type: 'k', color }, flag: 'q' });
            }
        }
        return moves;
    }

    addPawnMoves(moves, from, to, p, capture) {
        let promoRank = p.color === 'w' ? 0 : 7;
        if ((to >> 4) === promoRank) {
            ['q', 'r', 'b', 'n'].forEach(promo => moves.push({ from, to, p, capture, promo }));
        } else {
            moves.push({ from, to, p, capture });
        }
    }

    isAttacked(sq, attackerColor) {
        // Simplified attack detection via inverse move generation from the square
        let pDirs = attackerColor === 'w' ? [15, 17] : [-17, -15]; // Reverse perspective
        for (let d of pDirs) {
            let to = sq + d;
            if ((to & 0x88) === 0 && this.board[to] && this.board[to].color === attackerColor && this.board[to].type === 'p') return true;
        }
        let nDirs = [-33,-31,-18,-14,14,18,31,33];
        for (let d of nDirs) {
            let to = sq + d;
            if ((to & 0x88) === 0 && this.board[to] && this.board[to].color === attackerColor && this.board[to].type === 'n') return true;
        }
        let bDirs = [-17,-15,15,17], rDirs = [-16,-1,1,16];
        for (let d of bDirs) if (this.slideAttack(sq, d, attackerColor, ['b', 'q'])) return true;
        for (let d of rDirs) if (this.slideAttack(sq, d, attackerColor, ['r', 'q'])) return true;
        let kDirs = [-17,-16,-15,-1,1,15,16,17];
        for (let d of kDirs) {
            let to = sq + d;
            if ((to & 0x88) === 0 && this.board[to] && this.board[to].color === attackerColor && this.board[to].type === 'k') return true;
        }
        return false;
    }

    slideAttack(sq, d, color, types) {
        let to = sq;
        while (true) {
            to += d;
            if ((to & 0x88) !== 0) return false;
            let p = this.board[to];
            if (p) {
                if (p.color === color && types.includes(p.type)) return true;
                return false;
            }
        }
    }

    getLegalMoves() {
        let moves = this.generateMoves(this.turn);
        return moves.filter(m => {
            this.makeMove(m);
            let inCheck = this.isAttacked(this.kings[this.turn === 'w' ? 'b' : 'w'], this.turn);
            this.undoMove();
            return !inCheck;
        });
    }

    makeMove(m) {
        let hist = { 
            move: m, 
            castling: JSON.parse(JSON.stringify(this.castling)), 
            ep: this.epSquare, 
            half: this.halfMoves 
        };
        this.history.push(hist);

        this.board[m.from] = null;
        this.board[m.to] = m.promo ? { type: m.promo, color: m.p.color } : m.p;
        
        if (m.p.type === 'k') this.kings[m.p.color] = m.to;

        // Flags handling
        if (m.flag === 'e') this.board[m.to + (m.p.color === 'w' ? 16 : -16)] = null; // Remove ep captured pawn
        if (m.flag === 'k') { this.board[m.to - 1] = this.board[m.to + 1]; this.board[m.to + 1] = null; }
        if (m.flag === 'q') { this.board[m.to + 1] = this.board[m.to - 2]; this.board[m.to - 2] = null; }
        
        this.epSquare = m.flag === 'b' ? m.from + (m.p.color === 'w' ? -16 : 16) : null;
        
        // Castling rights update
        if (m.p.type === 'k') this.castling[m.p.color] = { k: false, q: false };
        let updateCastle = (sq) => {
            if (sq === 0) this.castling.b.q = false; if (sq === 7) this.castling.b.k = false;
            if (sq === 112) this.castling.w.q = false; if (sq === 119) this.castling.w.k = false;
        };
        updateCastle(m.from); updateCastle(m.to);

        if (m.p.type === 'p' || m.capture) this.halfMoves = 0; else this.halfMoves++;
        if (this.turn === 'b') this.moveNumber++;
        this.turn = this.turn === 'w' ? 'b' : 'w';
        this.recordPosition();
    }

    undoMove() {
        if (this.history.length === 0) return null;
        let hist = this.history.pop();
        let m = hist.move;
        
        this.unrecordPosition();
        this.turn = this.turn === 'w' ? 'b' : 'w';
        if (this.turn === 'b') this.moveNumber--;
        
        this.board[m.from] = m.p;
        this.board[m.to] = m.capture || null;
        
        if (m.p.type === 'k') this.kings[m.p.color] = m.from;

        if (m.flag === 'e') {
            this.board[m.to] = null;
            this.board[m.to + (m.p.color === 'w' ? 16 : -16)] = m.capture;
        }
        if (m.flag === 'k') { this.board[m.to + 1] = this.board[m.to - 1]; this.board[m.to - 1] = null; }
        if (m.flag === 'q') { this.board[m.to - 2] = this.board[m.to + 1]; this.board[m.to + 1] = null; }

        this.castling = hist.castling;
        this.epSquare = hist.ep;
        this.halfMoves = hist.half;
        return m;
    }

    recordPosition() {
        let f = this.generateFen().split(' ').slice(0, 4).join(' ');
        this.positionHistory[f] = (this.positionHistory[f] || 0) + 1;
    }
    unrecordPosition() {
        let f = this.generateFen().split(' ').slice(0, 4).join(' ');
        this.positionHistory[f]--;
        if (this.positionHistory[f] === 0) delete this.positionHistory[f];
    }

    getGameStatus() {
        let legalMoves = this.getLegalMoves();
        if (legalMoves.length === 0) {
            return this.isAttacked(this.kings[this.turn], this.turn === 'w' ? 'b' : 'w') ? 'checkmate' : 'stalemate';
        }
        if (this.halfMoves >= 100) return 'draw-50'; // 50-move rule
        if (Object.values(this.positionHistory).some(v => v >= 3)) return 'draw-3fold';
        return 'playing';
    }
}

/** Audio Synthesizer **/
const playSound = (type) => {
    if (app.settings.mute) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    
    let freq = type === 'move' ? 400 : (type === 'capture' ? 200 : 600);
    osc.frequency.value = freq;
    osc.type = 'sine';
    
    gain.gain.setValueAtTime(0.1, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.1);
    
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
};

/** AI Engine **/
const PieceValues = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const evaluatePosition = (game) => {
    let score = 0;
    for (let i = 0; i < 128; i++) {
        if ((i & 0x88) !== 0) continue;
        let p = game.board[i];
        if (p) {
            let val = PieceValues[p.type];
            // Center preference
            let r = i >> 4, c = i & 7;
            let centerBonus = (p.type === 'n' || p.type === 'p') ? ((3.5 - Math.abs(3.5 - r)) + (3.5 - Math.abs(3.5 - c))) * 5 : 0;
            score += p.color === 'w' ? (val + centerBonus) : -(val + centerBonus);
        }
    }
    return score;
};

const minimax = (game, depth, alpha, beta, isMaximizing, startDepth) => {
    let status = game.getGameStatus();
    if (status === 'checkmate') return isMaximizing ? -99999 + (startDepth - depth) : 99999 - (startDepth - depth);
    if (status.startsWith('draw')) return 0;
    if (depth === 0) return evaluatePosition(game);

    let moves = game.getLegalMoves();
    // Sort moves for better alpha-beta pruning (captures first)
    moves.sort((a, b) => (b.capture ? 1 : 0) - (a.capture ? 1 : 0));

    if (isMaximizing) {
        let maxEval = -Infinity;
        for (let m of moves) {
            game.makeMove(m);
            let ev = minimax(game, depth - 1, alpha, beta, false, startDepth);
            game.undoMove();
            maxEval = Math.max(maxEval, ev);
            alpha = Math.max(alpha, ev);
            if (beta <= alpha) break;
        }
        return maxEval;
    } else {
        let minEval = Infinity;
        for (let m of moves) {
            game.makeMove(m);
            let ev = minimax(game, depth - 1, alpha, beta, true, startDepth);
            game.undoMove();
            minEval = Math.min(minEval, ev);
            beta = Math.min(beta, ev);
            if (beta <= alpha) break;
        }
        return minEval;
    }
};

const getAIMove = (game, level) => {
    let moves = game.getLegalMoves();
    if (moves.length === 0) return null;
    
    // Level 1: Pure random
    if (level === 1) return moves[Math.floor(Math.random() * moves.length)];
    
    let depth = Math.ceil(level / 2); // Lv 2-3: D1, Lv 4-5: D2, Lv 6-7: D3/4
    let isWhite = game.turn === 'w';
    let bestMove = null;
    let bestValue = isWhite ? -Infinity : Infinity;
    
    // Add randomness for lower levels
    let randomness = level < 7 ? (7 - level) * 20 : 0;

    for (let m of moves) {
        game.makeMove(m);
        let val = minimax(game, depth - 1, -Infinity, Infinity, !isWhite, depth);
        val += (Math.random() * randomness - randomness/2);
        game.undoMove();

        if (isWhite && val > bestValue) { bestValue = val; bestMove = m; }
        else if (!isWhite && val < bestValue) { bestValue = val; bestMove = m; }
    }
    return bestMove || moves[0];
};

/** UI Application logic **/
const app = {
    game: new ChessEngine(),
    mode: 'ai',
    flipped: false,
    selectedSquare: null,
    legalMovesCache: [],
    timerInterval: null,
    time: 0,
    startTime: Date.now(),
    settings: {
        aiLevel: 4, theme: 'dark', boardTheme: 'classic', mute: false
    },
    stats: {
        wins: 0, losses: 0, draws: 0, bestStreak: 0, currentStreak: 0, totalTimeSecs: 0
    },

    init() {
        this.loadStorage();
        this.applySettings();
        if (localStorage.getItem('rc_saved_game')) {
            document.getElementById('btn-continue').style.display = 'inline-block';
        }
        this.updateStatsUI();
        
        // Register Service Worker
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker.register('service-worker.js').catch(err => console.log('PWA SW Registration failed:', err));
        }

        setInterval(() => {
            if (this.game.getGameStatus() === 'playing' && document.getElementById('game-screen').classList.contains('active')) {
                this.time++;
                this.stats.totalTimeSecs++;
                this.updateTimerUI();
                this.saveStorage();
            }
        }, 1000);
    },

    loadStorage() {
        const set = localStorage.getItem('rc_settings');
        if (set) Object.assign(this.settings, JSON.parse(set));
        const st = localStorage.getItem('rc_stats');
        if (st) Object.assign(this.stats, JSON.parse(st));
    },
    saveStorage() {
        localStorage.setItem('rc_settings', JSON.stringify(this.settings));
        localStorage.setItem('rc_stats', JSON.stringify(this.stats));
        if (document.getElementById('game-screen').classList.contains('active')) {
            localStorage.setItem('rc_saved_game', JSON.stringify({
                fen: this.game.generateFen(),
                mode: this.mode,
                time: this.time,
                flipped: this.flipped
            }));
            document.getElementById('btn-continue').style.display = 'inline-block';
        }
    },
    clearGameStorage() {
        localStorage.removeItem('rc_saved_game');
        document.getElementById('btn-continue').style.display = 'none';
    },

    applySettings() {
        document.documentElement.setAttribute('data-theme', this.settings.theme);
        
        // Setup CSS vars for board
        let root = document.documentElement;
        root.style.setProperty('--board-light', `var(--board-light-${this.settings.boardTheme})`);
        root.style.setProperty('--board-dark', `var(--board-dark-${this.settings.boardTheme})`);
        
        document.getElementById('ai-level').value = this.settings.aiLevel;
        document.getElementById('app-theme').value = this.settings.theme;
        document.getElementById('board-theme').value = this.settings.boardTheme;
        document.getElementById('mute-btn').innerText = this.settings.mute ? '🔇' : '🔊';
    },

    saveSettings() {
        this.settings.aiLevel = parseInt(document.getElementById('ai-level').value);
        this.settings.theme = document.getElementById('app-theme').value;
        this.settings.boardTheme = document.getElementById('board-theme').value;
        this.applySettings();
        this.saveStorage();
        this.renderBoard();
    },

    toggleMute() {
        this.settings.mute = !this.settings.mute;
        this.applySettings();
        this.saveStorage();
    },

    showScreen(id) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.getElementById(id).classList.add('active');
        if (id !== 'game-screen') this.updateStatsUI();
    },

    startGame(mode) {
        this.mode = mode;
        this.game.reset();
        this.flipped = (mode === 'ai' && false); // Default player is white
        this.time = 0;
        this.selectedSquare = null;
        document.getElementById('game-status-msg').innerText = '';
        this.updateBoard();
        this.showScreen('game-screen');
    },

    continueGame() {
        const saved = JSON.parse(localStorage.getItem('rc_saved_game'));
        if (saved) {
            this.mode = saved.mode;
            this.game.reset();
            this.game.loadFen(saved.fen);
            this.time = saved.time;
            this.flipped = saved.flipped;
            this.selectedSquare = null;
            document.getElementById('game-status-msg').innerText = '';
            this.updateBoard();
            this.showScreen('game-screen');
            if (this.mode === 'ai' && this.game.turn === 'b') this.triggerAI();
        }
    },

    flipBoard() {
        this.flipped = !this.flipped;
        this.renderBoard();
        this.saveStorage();
    },

    updateTimerUI() {
        let m = Math.floor(this.time / 60).toString().padStart(2, '0');
        let s = (this.time % 60).toString().padStart(2, '0');
        do