/**
 * Display-only adapters for the exact grammar emitted by the original runtime.
 * Values are read from the original message; save/report text stays canonical.
 * Unknown lines fall through unchanged rather than machine-translating prose.
 */
export type TextSurface = 'ui' | 'report' | 'forecast' | 'camp-status' | 'camp-action' | 'battle-stat';
type Lookup = (text: string) => string | undefined;
const zhSlots = '一二三四五六七八九十';
const slot = (s: string) => String(zhSlots.indexOf(s) + 1);
const known = (s: string, t: Lookup) => t(s.trim()) ?? s.trim();

export function itemEffectText(source: string, t: Lookup): string | undefined {
  const parts = source.split('　');
  const rendered = parts.map(p => {
    const exact = t(p);
    if (exact) return exact;
    const n = p.match(/^(攻击|防御|移动|兵力|士气)\s*([+−-]\d+%?)$/);
    if (n) return ({攻击:'Công',防御:'Thủ',移动:'Di chuyển',兵力:'Binh lực',士气:'Sĩ khí'} as Record<string,string>)[n[1]] + ' ' + n[2];
    const use = p.match(/^使用「(.+)」$/);
    if (use) return 'Dùng «' + known(use[1], t) + '»';
    return undefined;
  });
  return rendered.every(p => p !== undefined) ? rendered.join(' · ') : undefined;
}

function reportLine(s: string, t: Lookup): string | undefined {
  let m: RegExpMatchArray | null;
  const label = (s: string) => known(s, t);
  if ((m=s.match(/^—— 第 (\d+) 回合，(.+) ——$/))) return '— Lượt '+m[1]+' · '+label(m[2])+' —';
  if ((m=s.match(/^(我军|友军|敌军)行动。$/))) return 'Đến lượt '+label(m[1]).toLocaleLowerCase('vi-VN')+'.';
  if ((m=s.match(/^(.+?)移动至（([\d，]+)）。$/))) return label(m[1])+' di chuyển đến ('+m[2].replace(/，/g,', ')+').';
  if ((m=s.match(/^(.+?)施放「(.+)」。$/))) return label(m[1])+' thi triển «'+label(m[2])+'».';
  if (s==='战场剧情。') return 'Cốt truyện chiến trường.';
  if ((m=s.match(/^（(\d+)，(\d+)）变为(.+)。$/))) return '('+m[1]+', '+m[2]+') đổi thành '+label(m[3])+'.';
  if ((m=s.match(/^(.+?)与(.+?)单挑。$/))) return label(m[1])+' đấu tay đôi với '+label(m[2])+'.';
  if ((m=s.match(/^(.+?)(反击|攻击)(.+?)：兵力 -(\d+)(?:，士气 -(\d+))?$/))) return label(m[1])+' '+(m[2]==='反击'?'phản kích':'tấn công')+' '+label(m[3])+': binh lực −'+m[4]+(m[5]?' · sĩ khí −'+m[5]:'');
  if ((m=s.match(/^(.+?)格挡了(.+?)的(反击|攻击)。$/))) return label(m[1])+' đỡ đòn '+(m[3]==='反击'?'phản kích':'tấn công')+' của '+label(m[2])+'.';
  if ((m=s.match(/^(.+?)使出「(.+?)」：(.+?)兵力 -(\d+)$/))) return label(m[1])+' dùng «'+label(m[2])+'»: '+label(m[3])+' binh lực −'+m[4];
  if ((m=s.match(/^(.+?)的「(.+?)」被(.+?)识破$/))) return '«'+label(m[2])+'» của '+label(m[1])+' bị '+label(m[3])+' hóa giải.';
  const changes = (s: string) => s.split('，').map(x => {
    const n=x.match(/^(兵力|士气|经验) ([+−-]?\d+)$/);
    return n ? ({兵力:'Binh lực',士气:'Sĩ khí',经验:'KN'} as Record<string,string>)[n[1]]+' '+n[2] : x==='毫无变化'?'Không thay đổi':x;
  }).join(' · ');
  if ((m=s.match(/^(.+?)使出「(.+?)」：(.+?)(兵力 \+\d+(?:，士气 [+-]?\d+)?|士气 [+-]?\d+|毫无变化)$/))) return label(m[1])+' dùng «'+label(m[2])+'»: '+label(m[3])+' · '+changes(m[4]);
  if ((m=s.match(/^(.+?)(经验 \+\d+|升到 \d+ 级|，学会「.+」)(.*)$/))) {
    const tail=m[2]+m[3];
    const gain=tail.match(/经验 \+(\d+)/), level=tail.match(/升到 (\d+) 级/), learned=tail.match(/学会「(.+)」/);
    return label(m[1])+' · '+[gain?'KN +'+gain[1]:'',level?'Lên cấp '+level[1]:'',learned?'Học «'+learned[1].split('、').map(label).join(', ')+'»':''].filter(Boolean).join(' · ');
  }
  if ((m=s.match(/^(.+?)休整：((?:兵力|士气) \+\d+(?:，士气 \+\d+)?)$/))) return label(m[1])+' hồi phục: '+changes(m[2]);
  if ((m=s.match(/^(.+?)兵力 ([+-]?\d+)$/))) return label(m[1])+' binh lực '+m[2];
  if ((m=s.match(/^(.+?)陷入混乱！$/))) return label(m[1])+' rơi vào hỗn loạn!';
  if ((m=s.match(/^(.+?)恢复了秩序。$/))) return label(m[1])+' đã hết hỗn loạn.';
  if ((m=s.match(/^(.+?)撤退。$/))) return label(m[1])+' rút lui.';
  if ((m=s.match(/^(我军|友军|敌军)?援军赶到！$/))) return 'Viện quân'+(m[1]?' '+({'我军':'ta','友军':'đồng minh','敌军':'địch'} as Record<string,string>)[m[1]]:'')+' đã tới!';
  if ((m=s.match(/^(我军|友军|敌军)增援赶到！$/))) return 'Viện quân '+({'我军':'ta','友军':'đồng minh','敌军':'địch'} as Record<string,string>)[m[1]]+' đã tới!';
  if ((m=s.match(/^(胜利条件|目标)：(.+)$/))) return 'Mục tiêu: '+label(m[2]);
  if ((m=s.match(/^(.+?)触发「(.+)」。$/))) return label(m[1])+' kích hoạt «'+label(m[2])+'».';
  if ((m=s.match(/^缴获技能书「(.+)」，获胜后入库。$/))) return 'Thu được sách kỹ năng «'+label(m[1])+'», đưa vào kho sau khi thắng.';
  if ((m=s.match(/^(.+?)把「(.+?)」交给(.+)。$/))) return label(m[1])+' trao «'+label(m[2])+'» cho '+label(m[3])+'.';
  if ((m=s.match(/^(.+?)丢掉了「(.+)」。$/))) return label(m[1])+' vứt bỏ «'+label(m[2])+'».';
  return undefined;
}

function forecastLine(s: string, t: Lookup): string | undefined {
  let m: RegExpMatchArray | null;
  const label = (s: string) => known(s,t);
  if ((m=s.match(/^(.+?) · 基础伤害 (\d+)$/))) return label(m[1])+' · Sát thương cơ bản '+m[2];
  if ((m=s.match(/^士气 −(\d+) · (可能反击|无反击)$/))) return 'Sĩ khí −'+m[1]+' · '+label(m[2]);
  if ((m=s.match(/^格挡 (\d+)% · 技能另计$/))) return 'Đỡ đòn '+m[1]+'% · Chưa tính kỹ năng';
  if ((m=s.match(/^剩余兵力 (\d+)$/))) return 'Binh lực còn '+m[1];
  if ((m=s.match(/^(.+?) · (消耗道具|策略值 −\d+)$/))) return label(m[1])+' · '+(m[2]==='消耗道具'?'Tốn vật phẩm':m[2].replace('策略值','Mưu lực'));
  if ((m=s.match(/^(单体|十字|群体)(.+?) · (\d+) 队(，可能被识破)?$/))) return label(m[1])+' · '+m[2].split('、').map(label).join(', ')+' · '+m[3]+' đội'+(m[4]?', có thể bị hóa giải':'');
  if ((m=s.match(/^可攻击 (\d+) 队$/))) return 'Có thể tấn công '+m[1]+' đội';
  if ((m=s.match(/^可选 (\d+) 队 · (十字|单体|群体)$/))) return 'Có thể chọn '+m[1]+' đội · '+label(m[2]);
  if ((m=s.match(/^把(.+?)交给(.+)$/))) return 'Trao '+label(m[1])+' cho '+label(m[2]);
  if ((m=s.match(/^丢弃(.+)$/))) return 'Bỏ '+label(m[1]);
  return undefined;
}

/** Exact dynamic UI messages; numbers remain sourced from the running game. */
function uiLine(s: string, t: Lookup): string | undefined {
  let m: RegExpMatchArray | null;
  const label = (s: string) => known(s,t);
  const exact = t(s);
  if (exact) return exact;
  // Original tactical command entries have a full-width separator and a
  // numeric MP cost. Keep the action cost and disabled reason together.
  if ((m=s.match(/^(.+?)\u3000(\d+)(?:，(.+))?$/)) && t(m[1]) && (!m[3]||t(m[3]))) return label(m[1])+' · '+m[2]+' ML'+(m[3]?' — '+label(m[3]):'');
  // Archive errors are emitted by the actual parser/crypto and can be
  // nested inside a save/import/export failure. Do not discard unknown details.
  if ((m=s.match(/^(档([1-6])|自动档)的数据(格式无效|无效或与当前游戏进度不匹配)。$/))) {
    const slot=m[2]?'Ô '+m[2]:'Bản lưu tự động';
    return slot+(m[3]==='格式无效'?': định dạng dữ liệu không hợp lệ.':': dữ liệu không hợp lệ hoặc không khớp với tiến độ hiện tại.');
  }
  if ((m=s.match(/^(导入失败|导出失败|存档失败|保存失败|存档加密初始化失败)：(.+)$/s))) {
    const prefix=({'导入失败':'Không thể nhập bản lưu','导出失败':'Không thể xuất bản lưu','存档失败':'Không thể lưu game','保存失败':'Không thể lưu tệp','存档加密初始化失败':'Không thể khởi tạo mã hóa bản lưu'} as Record<string,string>)[m[1]];
    const detail=uiLine(m[2],t);
    if(detail||!/\p{Script=Han}/u.test(m[2])) return prefix+': '+(detail??m[2]);
  }
  if ((m=s.match(/^超过 (\d+) 回合，全军撤退$/))) return 'Hết giới hạn '+m[1]+' lượt, toàn quân rút lui.';
  if ((m=s.match(/^击破(.+)$/)) && t(m[1])) return 'Đánh bại '+label(m[1]);
  if ((m=s.match(/^(.+?)到达目的地$/)) && t(m[1])) return label(m[1])+' đã đến đích';
  if ((m=s.match(/^(.+?)撤退$/)) && t(m[1])) return label(m[1])+' rút lui';
  if ((m=s.match(/^(.+?)得到 (\d+) 金$/)) && t(m[1])) return label(m[1])+' nhận được '+m[2]+' vàng';
  if ((m=s.match(/^(.+?)得到「(.+)」$/)) && t(m[1]) && t(m[2])) return label(m[1])+' nhận được «'+label(m[2])+'»';
  if ((m=s.match(/^(.+?)道具已满，放弃了「(.+)」$/)) && t(m[1]) && t(m[2])) return label(m[1])+' đã đầy túi, bỏ lại «'+label(m[2])+'»';
  if ((m=s.match(/^剧本里的人 ([A-Za-z0-9_-]+) 在武将表里没有，加入这一步略过。$/))) return 'Không tìm thấy nhân vật '+m[1]+' trong danh sách võ tướng; bỏ qua bước gia nhập.';
  if ((m=s.match(/^(.+?) (加入|离队)。$/)) && t(m[1])) return label(m[1])+(m[2]==='加入'?' gia nhập đội.':' rời đội.');
  if ((m=s.match(/^(.+?) 升到 (\d+) 级。$/)) && t(m[1])) return label(m[1])+' lên cấp '+m[2]+'.';
  if ((m=s.match(/^同步文件：([a-zA-Z0-9_.%\-]+)$/))) return 'Tệp đồng bộ: '+m[1];
  if ((m=s.match(/^WebDAV 请求失败（HTTP (\d{3})），请检查地址、账号和服务器权限。$/))) return 'Yêu cầu WebDAV thất bại (HTTP '+m[1]+'). Hãy kiểm tra địa chỉ, tài khoản và quyền trên máy chủ.';
  if ((m=s.match(/^(.+?) 网页端请确认 WebDAV 服务器已允许当前网站跨域访问（CORS）。$/))) return label(m[1])+' '+label('网页端请确认 WebDAV 服务器已允许当前网站跨域访问（CORS）。');
  if ((m=s.match(/^(已上传；云端同名存档已覆盖。|云端存档已取得；确认后会替换本机全部手动档和自动档。)(.+)$/))) return label(m[1])+' '+label(m[2]);
  if ((m=s.match(/^(微信|支付宝)收款码$/))) return 'Mã thanh toán '+label(m[1]);
  if ((m=s.match(/^武将（(\d+)）$/))) return 'Võ tướng ('+m[1]+')';
  if ((m=s.match(/^包袱：(.+)$/))) {
    const items=m[1].split('　').map(p=>{const qty=p.match(/^(.+?)×(\d+)$/);return qty?label(qty[1])+' ×'+qty[2]:label(p);});
    return 'Hành trang: '+items.join(' · ');
  }
  if ((m=s.match(/^已研习 (\d+)\/(\d+)，天赋不占名额。(.*)$/))) return 'Đã học '+m[1]+'/'+m[2]+'; thiên phú không chiếm ô.'+(m[3]?' '+label(m[3]):'');
  if ((m=s.match(/^「(.+)」库存已设为 (\d+) 本。$/))) return 'Đã đặt kho «'+label(m[1])+'» thành '+m[2]+' quyển.';
  if ((m=s.match(/^「(.+)」(已加入武将的已学技能|已取消研习)。$/))) return '«'+label(m[1])+'»: '+label(m[2])+'.';
  if ((m=s.match(/^未修改。请确认武将可研习，或输入 0–(\d+) 的整数库存。$/))) return 'Chưa sửa. Hãy kiểm tra võ tướng có thể học hoặc nhập số nguyên từ 0–'+m[1]+'.';
  if ((m=s.match(/^(.+?) 已加入我方。(已在我军附近登场。|本关暂无法部署，可在下次出阵时编成。|可在编成中选择出阵。)$/))) return label(m[1])+' đã gia nhập quân ta. '+label(m[2]);
  if ((m=s.match(/^第(\d+)回合 · 敌军造成兵力损失 (\d+)(?: · 危急：(.+))?$/))) return 'Lượt '+m[1]+' · Tổn thất binh lực do địch: '+m[2]+(m[3]?' · Nguy cấp: '+m[3].split('、').map(label).join(', '):'');
  if ((m=s.match(/^(\d+)\s*条$/))) return m[1]+' chiến thuật';
  if ((m=s.match(/^档 ([一二三四五六])$/))) return 'Ô '+slot(m[1]);
  if ((m=s.match(/^已存入档([一二三四五六])。$/))) return 'Đã lưu vào ô '+slot(m[1])+'.';
  if ((m=s.match(/^已删除档([一二三四五六])。$/))) return 'Đã xóa ô '+slot(m[1])+'.';
  if ((m=s.match(/^备份 (\d+)$/))) return 'Bản sao '+m[1];
  if ((m=s.match(/^读取自动档备份([一二三四五六])$/))) return 'Tải bản sao tự động '+slot(m[1]);
  if ((m=s.match(/^自动档备份（(\d+)）· 仅限本机$/))) return 'Bản sao tự động ('+m[1]+') · Chỉ trên thiết bị';
  if ((m=s.match(/^(.+?)\s+(\d+) 个手动档 \+ (\d+) 个自动档$/))) return label(m[1])+' · '+m[2]+' ô thủ công + '+m[3]+' tự động';
  if ((m=s.match(/^(\d+) 金 · (\d+) 名武将\s*(.+)$/))) return m[1]+' vàng · '+m[2]+' võ tướng · '+m[3];
  if ((m=s.match(/^(.+?) · 第(\d+)回合$/))) return label(m[1])+' · Lượt '+m[2];
  if ((m=s.match(/^敌军演出 · (.+)$/))) return 'Tốc độ quân địch · '+label(m[1]);
  if ((m=s.match(/^格挡 (\d+)%$/))) return 'Đỡ đòn '+m[1]+'%';
  if ((m=s.match(/^被动技能：(.+)$/))) return 'Kỹ năng bị động: '+m[1].split('、').map(label).join(', ');
  if ((m=s.match(/^购买 · (\d+) 金$/))) return 'Mua · '+m[1]+' vàng';
  if ((m=s.match(/^研习・(\d+) 本$/))) return 'Học · '+m[1]+' quyển';
  if ((m=s.match(/^购买 · 研习｜库存 (\d+) 本$/))) return 'Mua · Học | Kho '+m[1]+' quyển';
  if ((m=s.match(/^已研习 (\d+)\/(\d+) 项；天赋不占名额。技能在特殊模式自动生效。$/))) return 'Đã học '+m[1]+'/'+m[2]+' kỹ năng. Thiên phú không chiếm ô học. Kỹ năng tự có hiệu lực ở chế độ đặc biệt.';
  if ((m=s.match(/^「(.+)」已放入技能书库。$/))) return 'Đã đưa «'+label(m[1])+'» vào kho sách.';
  if ((m=s.match(/^(.+?)已研习「(.+)」。$/))) return label(m[1])+' đã học «'+label(m[2])+'».';
  if ((m=s.match(/^(研习|购买 · \d+ 金)：(.+)$/))) return (m[1]==='研习'?'Học':m[1].replace('购买','Mua').replace('金','vàng'))+': '+label(m[2]);
  if ((m=s.match(/^(.+?)・攻略$/))) return label(m[1])+' · Hướng dẫn';
  if ((m=s.match(/^(?:当前第 (\d+) 回合\s*)?回合上限：(\d+)$/))) return (m[1]?'Lượt hiện tại '+m[1]+' · ':'')+'Giới hạn: '+m[2]+' lượt';
  if ((m=s.match(/^敌军 (\d+) 队(?:；主将：(.+))?$/))) return 'Địch: '+m[1]+' đội'+(m[2]?' · Chủ tướng: '+label(m[2]):'');
  if ((m=s.match(/^(.+?)，(.+)$/)) && t(m[1]) && t(m[2])) return label(m[1])+': '+label(m[2]);
  if ((m=s.match(/^战役进度(?: · (.+?))? · 已胜 (\d+) 关$/))) return 'Tiến độ chiến dịch'+(m[1]?' · '+label(m[1]):'')+' · Thắng '+m[2]+' màn';
  // Source-derived camp actions and equipment comparison. Keep all numbers
  // and source ownership intact; never infer an unknown piece of equipment.
  if ((m=s.match(/^必须出阵者优先，已按等级编成 (\d+) 名。$/))) return 'Ưu tiên tướng bắt buộc, đã chọn '+m[1]+' tướng theo cấp.';
  if ((m=s.match(/^已按本关限制编成 (\d+) 名(?:，还可选 (\d+) 名)?。$/))) return 'Đã chọn '+m[1]+' tướng theo giới hạn màn'+(m[2]?'; còn '+m[2]+' vị trí':'')+'.';
  if ((m=s.match(/^沿用预览\s+(.+)$/))) {
    const names=m[1].split('、').map(n=>t(n));
    if(names.every(n=>n!==undefined)) return 'Đội hình trước: '+names.join(', ');
  }
  if (s==='本关没有可沿用的武将。') return 'Màn này không có tướng nào từ đội hình trước có thể tham chiến.';
  if ((m=s.match(/^同类取最高。(随身已满，请先放回一件道具。|同伴的装备须先放回包袱。)$/))) return 'Cùng loại chỉ tính hiệu quả cao nhất. '+label(m[1]);
  if ((m=s.match(/^(.+?)的(胜场|装备比较)$/)) && t(m[1])) return (m[2]==='胜场'?'Trận thắng của ':'So sánh trang bị: ')+label(m[1]);
  const gains=s.split('、').map(part=>{
    const stat=part.match(/^(攻|防|移) (\d+)→(\d+)(%?)$/);
    if(stat) return ({攻:'Công',防:'Thủ',移:'Di chuyển'} as const)[stat[1] as '攻'|'防'|'移']+' '+stat[2]+'→'+stat[3]+stat[4];
    if(part==='回兵力')return 'Hồi binh lực';
    if(part==='回士气')return 'Hồi sĩ khí';
    return undefined;
  });
  if(gains.every(g=>g!==undefined)) return gains.join(' · ');
  if ((m=s.match(/^(.+?) 转职为(.+?)。$/)) && t(m[1]) && t(m[2])) return label(m[1])+' đã chuyển thành '+label(m[2])+'.';
  if ((m=s.match(/^装备比较 · 攻 \+(\d+)%\s*防 \+(\d+)%\s*移 \+(\d+)$/))) return 'So sánh trang bị · Công +'+m[1]+'% · Thủ +'+m[2]+'% · Di chuyển +'+m[3];
  if ((m=s.match(/^成长与战绩 · (\d+) 胜 · 击退 (\d+)$/))) return 'Cấp độ và chiến tích · '+m[1]+' trận thắng · '+m[2]+' đội địch bị đánh lui';
  if ((m=s.match(/^本关\s+(.+?) · 限 (\d+) 回合$/))) return 'Màn này: '+label(m[1])+' · Tối đa '+m[2]+' lượt';
  if ((m=s.match(/^目标\s+(.+)$/))) return 'Mục tiêu: '+label(m[1]);
  if ((m=s.match(/^最近一胜\s+(.+?) · (\d+) 回合$/))) return 'Thắng gần nhất: '+label(m[1])+' · '+m[2]+' lượt';
  if ((m=s.match(/^(已胜|未胜)\s+(.+)$/))) return (m[1]==='已胜'?'Đã thắng: ':'Chưa thắng: ')+m[2].split('、').map(label).join(', ');
  if ((m=s.match(/^(.+?)\s*VS\s*(.+)$/))) return label(m[1])+' VS '+label(m[2]);
  if ((m=s.match(/^第 (\d+) 回合(我军|友军|敌军)行动开始时$/))) return 'Khi bắt đầu lượt '+m[1]+' của '+label(m[2]);
  if ((m=s.match(/^(.+?)与(.+?)相邻时$/))) return 'Khi '+label(m[1])+' đứng cạnh '+label(m[2]);
  if ((m=s.match(/^(.+?)进入区域（(\d+)，(\d+)）至（(\d+)，(\d+)）时$/))) return 'Khi '+label(m[1])+' vào vùng ('+m[2]+', '+m[3]+') đến ('+m[4]+', '+m[5]+')';
  if ((m=s.match(/^(.+?)到达坐标（(\d+)，(\d+)）时$/))) return 'Khi '+label(m[1])+' đến tọa độ ('+m[2]+', '+m[3]+')';
  if ((m=s.match(/^击破(.+)时$/))) return 'Khi đánh bại '+label(m[1]);
  if ((m=s.match(/^胜利：(.+)。失败：主将撤退，或 (\d+) 回合内未能取胜。$/))) return 'Điều kiện thắng: '+label(m[1])+' Thua: chủ tướng rút lui hoặc không thắng trong '+m[2]+' lượt.';
  if ((m=s.match(/^赏金 (\d+) ＋ 拾得 (\d+)$/))) return 'Thưởng '+m[1]+' + thu được '+m[2];
  if ((m=s.match(/^历时 (\d+) 金军资，(\d+) 名武将。$/))) return 'Quân phí cuối chiến dịch: '+m[1]+' vàng · '+m[2]+' võ tướng.';
  if ((m=s.match(/^(.+?) 完$/)) && t(m[1])) return label(m[1])+' — Hết';
  if ((m=s.match(/^历时 (\d+) 回合$/))) return 'Số lượt: '+m[1];
  if ((m=s.match(/^上限 (\d+) 回合$/))) return 'Giới hạn '+m[1]+' lượt';
  if ((m=s.match(/^军资 (\d+) → (\d+)$/))) return 'Quân phí '+m[1]+' → '+m[2];
  if ((m=s.match(/^转(.+)$/)) && t(m[1])) return 'Chuyển sang '+label(m[1]);
  const effect = itemEffectText(s,t);
  if (effect) return effect;
  if ((m=s.match(/^(.+?) \+(\d+)%$/)) && t(m[1])) return label(m[1])+' +'+m[2]+'%';
  if ((m=s.match(/^(.+?)\s*（(.+)）$/)) && t(m[1])) {
    const effect=itemEffectText(m[2],t);
    if(effect) return label(m[1])+' ('+effect+')';
  }
  if (s.includes(' · ')) {
    const parts=s.split(' · '), out=parts.map(p=>t(p));
    if(out.every(x=>x!==undefined)) return out.join(' · ');
  }
  return itemEffectText(s,t);
}

export function formatRuntime(source: string, t: Lookup, surface: TextSurface): string | undefined {
  if(surface==='report') return reportLine(source,t) ?? uiLine(source,t);
  if(surface==='forecast') {
    const lines=source.split('\n');
    const out=lines.map(line=>forecastLine(line,t) ?? uiLine(line,t) ?? (line.split('、').every(x=>t(x))?line.split('、').map(x=>known(x,t)).join(', '):undefined) ?? line);
    return out.some((x,i)=>x!==lines[i])?out.join('\n'):undefined;
  }
  return uiLine(source,t);
}
